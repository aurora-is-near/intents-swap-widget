import { IntentsSDK } from '@defuse-protocol/intents-sdk';
import { snakeCase } from 'change-case';

import { logger } from '@/logger';
import { useConfig } from '@/config';
import { TransferError } from '@/errors';
import { isErrorLikeObject } from '@/utils/isErrorLikeObject';
import { getResponseErrorMessage } from '@/utils/getResponseErrorMessage';
import { getConfidentialAccessToken } from '@/utils/confidential/session';
import { createIntentSigner } from '@/utils/intents/signers/createIntentSigner';
import { getIntentsAccountId } from '@/utils/intents/getIntentsAccountId';
import { getTransactionLink } from '@/utils/formatters/getTransactionLink';
import { isUserDeniedSigning } from '@/utils/checkers/isUserDeniedSigning';
import { useComputedSnapshot, useUnsafeSnapshot } from '@/machine/snap';
import { FALLBACK_REFERRAL } from '@/constants';
import { NATIVE_NEAR_DUMB_ASSET_ID, WNEAR_ASSET_ID } from '@/constants/tokens';
import {
  assertPreparedIntent,
  requestIntentForSigning,
  submitSignedIntent,
} from '@/utils/intents/oneClickIntentApi';
import { assertSwapTransferIntent } from '@/utils/intents/assertSwapTransferIntent';

import type { TransferResult } from '@/types/transfer';
import type { Context } from '@/machine/context';

import type { Providers } from '../types/providers';
import type { Plugins } from '../types/connectors';

import { useIntentsAccountType } from './useIntentsAccountType';

type IntentsTransferArgs = {
  providers?: Providers;
  plugins?: Plugins;
};

type MakeArgs = {
  onPending: (reason: 'WAITING_CONFIRMATION' | 'PROCESSING') => void;
};

const getQuote = (ctx: Context) => {
  if (!ctx.quote || ctx.quote.dry) {
    throw new TransferError({
      code: 'TRANSFER_INVALID_INITIAL',
      meta: { message: 'Quote is required for an intents transfer' },
    });
  }

  if (ctx.quote.type !== 'QUOTE_REAL_WITH_AMOUNT') {
    throw new TransferError({
      code: 'TRANSFER_INVALID_INITIAL',
      meta: { message: 'An intents transfer needs a quote with an amount' },
    });
  }

  return ctx.quote;
};

const CONFIDENTIAL_SIGN_IN_MESSAGE =
  'Sign in to Confidential Intents to swap these funds';

export const useMakeIntentsTransfer = ({
  providers,
  plugins,
}: IntentsTransferArgs) => {
  const { ctx } = useUnsafeSnapshot();
  const { isDirectNearTokenWithdrawal } = useComputedSnapshot();
  const { intentsAccountType } = useIntentsAccountType();
  const {
    apiKey,
    referral,
    intentsAccountId: configuredAccountId,
  } = useConfig();

  const make = async ({
    onPending,
  }: MakeArgs): Promise<TransferResult | undefined> => {
    if (!ctx.walletAddress) {
      throw new TransferError({
        code: 'TRANSFER_INVALID_INITIAL',
        meta: { message: 'No connected wallet to sign a transfer.' },
      });
    }

    if (!ctx.sourceToken || !ctx.targetToken) {
      throw new TransferError({
        code: 'TRANSFER_INVALID_INITIAL',
        meta: { message: 'No token selected to transfer.' },
      });
    }

    if (!ctx.sourceToken.isIntent) {
      throw new TransferError({
        code: 'TRANSFER_INVALID_INITIAL',
        meta: {
          message:
            'For a non-intents source token use useMakeQuoteTransfer instead',
        },
      });
    }

    if (!intentsAccountType) {
      throw new TransferError({
        code: 'TRANSFER_INVALID_INITIAL',
        meta: { message: 'Intents account type is not defined' },
      });
    }

    const signer = await createIntentSigner({
      intentsAccountType,
      walletAddress: ctx.walletAddress,
      providers,
      plugins,
    });

    const signerId = getIntentsAccountId({
      walletAddress: ctx.walletAddress,
      addressType: intentsAccountType,
    });

    if (!signerId) {
      throw new TransferError({
        code: 'TRANSFER_INVALID_INITIAL',
        meta: { message: 'Unable to derive the intents signer ID' },
      });
    }

    // Only the account's own wallet can sign for it: a wallet configured to
    // act for another account (`intentsAccountId`) can't spend its balance.
    if (configuredAccountId && configuredAccountId !== signerId) {
      throw new TransferError({
        code: 'TRANSFER_INVALID_INITIAL',
        meta: { message: 'The connected wallet can’t sign for this account.' },
      });
    }

    const { depositAddress, amountIn } = getQuote(ctx);
    // The quote's origin asset, which the intent must transfer.
    const sourceAssetId =
      ctx.sourceToken.assetId === NATIVE_NEAR_DUMB_ASSET_ID
        ? WNEAR_ASSET_ID
        : ctx.sourceToken.assetId;

    // Funds on Confidential Intents move only with the user's session.
    const isConfidential = !!ctx.sourceToken.isConfidential;
    const accessToken = isConfidential
      ? await getConfidentialAccessToken(apiKey, signerId)
      : undefined;

    if (isConfidential && !accessToken) {
      throw new TransferError({
        code: 'DIRECT_TRANSFER_ERROR',
        meta: { message: CONFIDENTIAL_SIGN_IN_MESSAGE },
      });
    }

    onPending('WAITING_CONFIRMATION');

    try {
      logger.debug('[WIDGET] Request intent payload from 1Click.', {
        standard: signer.standard,
        signerId,
        depositAddress,
      });

      const generated = await requestIntentForSigning({
        apiKey,
        accessToken,
        request: {
          type: 'swap_transfer',
          standard: signer.standard,
          signerId,
          depositAddress,
        },
      });

      assertPreparedIntent(generated.intent, signer.standard);

      // The fee service builds the intent, so check it does what the accepted
      // quote says before the user is asked to sign it.
      assertSwapTransferIntent(generated.intent, {
        signerId,
        depositAddress,
        tokenId: sourceAssetId,
        amount: amountIn,
        isConfidential,
      });

      logger.debug('[WIDGET] Sign the exact 1Click intent payload.', {
        correlationId: generated.correlationId,
        standard: signer.standard,
      });
      const signedData = await signer.signIntent(generated.intent);

      onPending('PROCESSING');

      // Signing can take minutes (hardware wallets, WalletConnect), so the
      // session's token is fetched again, refreshed if it is about to expire.
      const submitAccessToken = isConfidential
        ? await getConfidentialAccessToken(apiKey, signerId)
        : undefined;

      if (isConfidential && !submitAccessToken) {
        throw new Error(CONFIDENTIAL_SIGN_IN_MESSAGE);
      }

      logger.debug('[WIDGET] Submit signed intent to 1Click.');
      const submitted = await submitSignedIntent({
        apiKey,
        accessToken: submitAccessToken,
        request: { type: 'swap_transfer', signedData },
      });

      if (!submitted.intentHash) {
        throw new Error('1Click returned no intent hash');
      }

      // A confidential intent settles off the public intents.near chain, so
      // there is no transaction to wait for: 1Click's status reports progress.
      if (isConfidential) {
        return {
          intent: submitted.intentHash,
          hash: submitted.intentHash,
          transactionLink: getTransactionLink(depositAddress),
          isOneClickDeposit: true,
        };
      }

      logger.debug('[WIDGET] Wait for intent settlement.', {
        correlationId: submitted.correlationId,
        intentHash: submitted.intentHash,
      });

      const sdk = new IntentsSDK({
        referral: snakeCase(referral ?? FALLBACK_REFERRAL),
      });

      const intentTx = await sdk.waitForIntentSettlement({
        intentHash: submitted.intentHash,
      });

      logger.debug('[WIDGET] Intent settled.', intentTx);

      return {
        intent: submitted.intentHash,
        hash: intentTx.hash,
        transactionLink: isDirectNearTokenWithdrawal
          ? getTransactionLink(intentTx.hash, { isDirectNearTransfer: true })
          : getTransactionLink(depositAddress),
        isOneClickDeposit: !isDirectNearTokenWithdrawal,
      };
    } catch (e: unknown) {
      logger.error('[TRANSFER ERROR]', e);

      if (isErrorLikeObject(e) && isUserDeniedSigning(e)) {
        logger.warn('User denied signing the transaction');

        return undefined;
      }

      throw new TransferError({
        code: 'DIRECT_TRANSFER_ERROR',
        meta: {
          message: getResponseErrorMessage(e) ?? 'Unable to submit the intent',
        },
      });
    }
  };

  return { make };
};
