import { logger } from '@/logger';
import { TransferError } from '@/errors';
import { INTENTS_CONTRACT } from '@/constants';
import { notReachable } from '@/utils/notReachable';
import { localStorageTyped } from '@/utils/localstorage';
import { queryContract } from '@/utils/near/queryContract';
import { generateRandomBytes } from '@/utils/near/getRandomBytes';
import { getIntentsAccountId } from '@/utils/intents/getIntentsAccountId';
import type { IntentsAccountType } from '@/types/config';
import type { NearWalletBase as NearWallet } from '@/types/near';
import type { Providers } from '@/types/providers';
import type { Plugins } from '@/types/connectors';

import { createNearWalletSigner } from './near';
import { IntentSignerPrivy } from './privy';
import { IntentSignerSolana } from './solana';
import { IntentSignerStellar } from './stellar';
import { IntentSignerWebAuthn } from './webauthn';
import type { PreparedIntentSigner } from './types';

const validateNearPublicKey = async (
  nearProvider: NearWallet,
  walletAddress: string,
) => {
  let publicKey = localStorageTyped.getItem('nearWalletsPk')[walletAddress];

  if (!nearProvider.signMessage) {
    throw new TransferError({
      code: 'DIRECT_TRANSFER_ERROR',
      meta: { message: "Your wallet doesn't support signing messages" },
    });
  }

  if (!publicKey) {
    try {
      const res = await nearProvider.signMessage({
        message: 'Authenticate',
        recipient: 'intents.near',
        nonce: Buffer.from(generateRandomBytes(32)),
      });

      if (!res) {
        throw new TransferError({
          code: 'DIRECT_TRANSFER_ERROR',
          meta: { message: 'Signing message failed' },
        });
      }

      publicKey = res.publicKey;
      localStorageTyped.setItem('nearWalletsPk', {
        [walletAddress]: res.publicKey,
      });
    } catch (e: unknown) {
      throw new TransferError({
        code: 'DIRECT_TRANSFER_ERROR',
        meta: { message: "Your wallet doesn't support signing messages" },
      });
    }
  }

  const accountId = getIntentsAccountId({
    walletAddress,
    addressType: 'near',
  });

  const hasPublicKey = await queryContract({
    contractId: INTENTS_CONTRACT,
    methodName: 'has_public_key',
    args: {
      account_id: accountId,
      public_key: publicKey,
    },
  });

  if (!hasPublicKey) {
    try {
      await nearProvider.signAndSendTransactions({
        transactions: [
          {
            receiverId: INTENTS_CONTRACT,
            signerId: walletAddress,
            actions: [
              {
                type: 'FunctionCall',
                params: {
                  methodName: 'add_public_key',
                  args: { public_key: publicKey },
                  gas: '100000000000000',
                  deposit: '1',
                },
              },
            ],
          },
        ],
      });
    } catch (e: unknown) {
      throw new TransferError({
        code: 'DIRECT_TRANSFER_ERROR',
        meta: { message: 'Unable to add public key to intents account' },
      });
    }
  }
};

type Args = {
  intentsAccountType: IntentsAccountType;
  walletAddress: string;
  providers?: Providers;
  plugins?: Plugins;
};

/**
 * The signer for the connected wallet's intents account. A NEAR account must
 * have its key registered with `intents.near` to sign for it, so this may ask
 * the wallet to register it first.
 */
export const createIntentSigner = async ({
  intentsAccountType,
  walletAddress,
  providers,
  plugins,
}: Args): Promise<PreparedIntentSigner> => {
  switch (intentsAccountType) {
    case 'evm':
      if (!providers?.evm) {
        throw new TransferError({
          code: 'TRANSFER_INVALID_INITIAL',
          meta: { message: 'No EVM provider configured' },
        });
      }

      logger.debug('[WIDGET] Use EVM signer.');

      return new IntentSignerPrivy({ walletAddress }, providers.evm);

    case 'sol':
      if (!providers?.sol) {
        throw new TransferError({
          code: 'TRANSFER_INVALID_INITIAL',
          meta: { message: 'No SOL provider configured' },
        });
      }

      logger.debug('[WIDGET] Use SOL signer.');

      return new IntentSignerSolana({ walletAddress }, providers.sol);

    case 'near': {
      if (!providers?.near) {
        throw new TransferError({
          code: 'TRANSFER_INVALID_INITIAL',
          meta: { message: 'No NEAR provider configured' },
        });
      }

      logger.debug('[WIDGET] Use NEAR signer.');
      await validateNearPublicKey(providers.near(), walletAddress);

      return createNearWalletSigner({
        walletAddress,
        getProvider: providers.near,
      });
    }

    case 'stellar': {
      if (!providers?.stellar) {
        throw new TransferError({
          code: 'TRANSFER_INVALID_INITIAL',
          meta: { message: 'No Stellar provider configured' },
        });
      }

      const stellarPlugin = plugins?.stellar;

      if (!stellarPlugin) {
        throw new TransferError({
          code: 'TRANSFER_INVALID_INITIAL',
          meta: { message: 'No Stellar network plugin configured' },
        });
      }

      logger.debug('[WIDGET] Use Stellar signer.');

      return new IntentSignerStellar(
        { walletAddress },
        providers.stellar,
        stellarPlugin,
      );
    }

    case 'webauthn':
      if (!providers?.webauthn) {
        throw new TransferError({
          code: 'TRANSFER_INVALID_INITIAL',
          meta: { message: 'No passkey provider configured' },
        });
      }

      logger.debug('[WIDGET] Use passkey signer.');

      return new IntentSignerWebAuthn({ walletAddress }, providers.webauthn);

    default:
      return notReachable(intentsAccountType);
  }
};
