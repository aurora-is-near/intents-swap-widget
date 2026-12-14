import { useCallback, useEffect, useReducer, useState } from 'react';
import { proxy, useSnapshot } from 'valtio';
import {
  type IntentsSessionState,
  proofRpcUrls,
} from '@aurora-is-near/intents-connect';

import { useConfig } from '@/config';
import { logger } from '@/logger';
import { WidgetError } from '@/errors';
import { isDryQuote } from '@/machine/guards/checks/isDryQuote';
import { isErrorLikeObject } from '@/utils/isErrorLikeObject';
import { isUserDeniedSigning } from '@/utils/checkers/isUserDeniedSigning';
import { useUnsafeSnapshot } from '@/machine/snap';
import {
  CONFIDENTIAL_ACCOUNT_TYPES,
  getConfidentialClient,
  restoreConfidentialSession,
} from '@/utils/confidential/session';
import { signOwnershipProof } from '@/utils/confidential/signOwnershipProof';
import { createIntentSigner } from '@/utils/intents/signers/createIntentSigner';
import { getIntentsAccountId } from '@/utils/intents/getIntentsAccountId';
import type { ChainsFilter } from '@/types/chain';

import { useIntentsAccountId } from './useIntentsAccountId';
import { useIntentsAccountType } from './useIntentsAccountType';

const NO_SESSION = proxy<IntentsSessionState>({ status: 'anonymous' });

/** The user declined to sign: not an error worth reporting. */
export const isSignInRejection = (error: unknown) =>
  isErrorLikeObject(error) &&
  (isUserDeniedSigning(error) ||
    ('code' in error && error.code === 'USER_REJECTED'));

/**
 * The user's Confidential Intents session: whether they have signed in for
 * the connected account, and `authorize` to sign the message that does so.
 */
export const useConfidentialSession = () => {
  const { ctx } = useUnsafeSnapshot();
  const { apiKey, providers, plugins } = useConfig();
  const { intentsAccountType } = useIntentsAccountType();
  const intentsAccountId = useIntentsAccountId();

  const client = apiKey ? getConfidentialClient(apiKey) : undefined;
  const state = useSnapshot(client?.session.state ?? NO_SESSION);

  // The account whose stored session has been looked up. Until then the
  // status reads `anonymous` without meaning the user has to sign in.
  const [restoredFor, setRestoredFor] = useState<{ id?: string }>();

  // Follow the connected account: load its stored session, or none.
  useEffect(() => {
    if (!client) {
      return undefined;
    }

    let isCurrent = true;

    void restoreConfidentialSession(client, intentsAccountId).then(() => {
      if (isCurrent) {
        setRestoredFor({ id: intentsAccountId });
      }
    });

    return () => {
      isCurrent = false;
    };
  }, [client, intentsAccountId]);

  const isRestoring = !!client && restoredFor?.id !== intentsAccountId;

  // Only the account's own wallet can sign for it, so a wallet configured to
  // act for another account (`intentsAccountId`) can't open its session.
  const walletAccountId = getIntentsAccountId({
    walletAddress: ctx.walletAddress,
    addressType: intentsAccountType,
  });

  const isSupported =
    !!apiKey &&
    (!intentsAccountType ||
      CONFIDENTIAL_ACCOUNT_TYPES.includes(intentsAccountType)) &&
    (!walletAccountId || walletAccountId === intentsAccountId);

  const isCurrentAccount =
    !!intentsAccountId && state.intentsAccountId === intentsAccountId;

  const status = isCurrentAccount ? state.status : 'anonymous';

  const authorize = useCallback(async () => {
    if (
      !client ||
      !ctx.walletAddress ||
      !intentsAccountType ||
      !intentsAccountId
    ) {
      throw new WidgetError('Connect a wallet to see confidential balances');
    }

    const { walletAddress } = ctx;

    await client.session.authorizeWith(intentsAccountId, async () =>
      signOwnershipProof({
        signer: await createIntentSigner({
          intentsAccountType,
          walletAddress,
          providers,
          plugins,
        }),
        signerId: intentsAccountId,
        rpcUrls: proofRpcUrls(client.intentsApi),
      }),
    );
  }, [
    client,
    ctx.walletAddress,
    intentsAccountType,
    intentsAccountId,
    providers,
    plugins,
  ]);

  // `authorize` for a button: a declined or failed signature is shown by the
  // session's status and error, so it is not thrown.
  const signIn = useCallback(() => {
    authorize().catch((e: unknown) => {
      if (!isSignInRejection(e)) {
        logger.error('Unable to sign in to Confidential Intents', e);
      }
    });
  }, [authorize]);

  const logout = useCallback(async () => {
    try {
      await client?.session.logout();
    } catch (error) {
      logger.warn('Unable to sign out of the confidential session', error);
    }
  }, [client]);

  return {
    session: client?.session,
    intentsAccountId,
    isSupported,
    isRestoring,
    status,
    isAuthorized: status === 'authorized',
    error: isCurrentAccount ? state.error : undefined,
    authorize,
    signIn,
    logout,
  };
};

/**
 * Whether confidential tokens can be used: the widget is in confidential
 * mode with intents balances on, and the connected wallet (if any) can sign
 * in to the confidential account.
 */
export const useAreConfidentialTokensAvailable = () => {
  const { ctx } = useUnsafeSnapshot();
  const { enableAccountAbstraction } = useConfig();
  const { isSupported } = useConfidentialSession();

  return (
    !!enableAccountAbstraction &&
    ctx.confidentialMode === 'confidential' &&
    isSupported
  );
};

/**
 * Whether the tokens list offers the Confidential Intents network: confidential
 * tokens are available and the list shows intents balances.
 */
export const useIsConfidentialNetworkAvailable = (
  chainsFilter: ChainsFilter,
) => {
  const areAvailable = useAreConfidentialTokensAvailable();

  return areAvailable && chainsFilter.intents !== 'none';
};

/**
 * Whether the selected swap moves confidential funds and needs the user to
 * sign in first. A dry quote (no wallet, or not enough balance) only shows a
 * price on the public rails, so it needs no session.
 */
export const useConfidentialSignInRequired = () => {
  const { ctx } = useUnsafeSnapshot();
  const { isAuthorized, isRestoring, status, signIn } =
    useConfidentialSession();

  const isConfidentialSwap =
    !!ctx.sourceToken?.isConfidential || !!ctx.targetToken?.isConfidential;

  return {
    isRequired:
      isConfidentialSwap &&
      !!ctx.walletAddress &&
      !isDryQuote(ctx) &&
      !isAuthorized,
    isPending: isRestoring || status === 'authorizing',
    signIn,
  };
};

// Accounts already offered to sign in while their wallet is connected: after
// that only the sign-in buttons ask. An account is offered again when its
// wallet next connects.
const signInOffered = new Set<string>();

/**
 * Offers to sign in to Confidential Intents when a wallet connects, while
 * `isEnabled`: `isOpen` says to show the offer, which explains why the
 * signature is needed. The wallet opens only from `accept`, a click. It waits
 * for the stored session to load, so a user who signed in earlier in this tab
 * is not asked again.
 */
export const useConfidentialSignInOffer = (isEnabled: boolean) => {
  const { ctx } = useUnsafeSnapshot();
  const { intentsAccountType } = useIntentsAccountType();
  const {
    status,
    error,
    intentsAccountId,
    isSupported,
    isRestoring,
    authorize,
  } = useConfidentialSession();

  const [, rerender] = useReducer((count: number) => count + 1, 0);

  const connectedAccountId = ctx.walletAddress ? intentsAccountId : undefined;

  // A disconnected or switched-away account is offered again when it next
  // connects.
  useEffect(() => {
    signInOffered.forEach((accountId) => {
      if (accountId !== connectedAccountId) {
        signInOffered.delete(accountId);
      }
    });
  }, [connectedAccountId]);

  const isOpen =
    isEnabled &&
    isSupported &&
    !!intentsAccountType &&
    !!connectedAccountId &&
    !isRestoring &&
    status !== 'authorized' &&
    !signInOffered.has(connectedAccountId);

  const dismiss = useCallback(() => {
    if (connectedAccountId) {
      signInOffered.add(connectedAccountId);
      rerender();
    }
  }, [connectedAccountId]);

  // Closes once signed in (or declined in the wallet); any other failure
  // stays open, with `error`, to try again.
  const accept = useCallback(() => {
    authorize().then(dismiss, (e: unknown) => {
      if (isSignInRejection(e)) {
        dismiss();

        return;
      }

      logger.error('Unable to sign in to Confidential Intents', e);
    });
  }, [authorize, dismiss]);

  return {
    isOpen,
    isSigning: status === 'authorizing',
    hasError: !!error && !isSignInRejection(error),
    accept,
    dismiss,
  };
};
