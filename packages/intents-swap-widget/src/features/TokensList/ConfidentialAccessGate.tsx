import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { useUnsafeSnapshot } from '@/machine/snap';
import { useTypedTranslation } from '@/localisation';
import { useWalletConnection } from '@/hooks/useWalletConnection';
import {
  isSignInRejection,
  useConfidentialSession,
} from '@/hooks/useConfidentialSession';
import { useIntentsAccountType } from '@/hooks/useIntentsAccountType';

import { TokensListPlaceholder } from './TokensListPlaceholder';

type Props = {
  className?: string;
  children: ReactNode;
};

/**
 * Shows its children (the confidential tokens) once the user has signed in
 * to Confidential Intents. Until then it asks them to connect a wallet, and
 * then to sign the message that unlocks their balances — requested as soon
 * as a wallet is connected, and again from a button if they declined.
 */
export const ConfidentialAccessGate = ({ className, children }: Props) => {
  const { t } = useTypedTranslation();
  const { ctx } = useUnsafeSnapshot();
  const { walletSignIn } = useWalletConnection();
  const { intentsAccountType } = useIntentsAccountType();
  const { status, error, intentsAccountId, isRestoring, signIn } =
    useConfidentialSession();

  // Ask once per account on its own; after that only from the button, so a
  // declined signature does not reopen the wallet in a loop.
  const requestedFor = useRef<string | undefined>(undefined);

  const needsSignIn = status === 'anonymous' || status === 'expired';

  // Wait for the stored session to load: a user who signed in earlier in
  // this tab is not asked again.
  useEffect(() => {
    if (
      !ctx.walletAddress ||
      !intentsAccountId ||
      isRestoring ||
      !needsSignIn ||
      requestedFor.current === intentsAccountId
    ) {
      return;
    }

    requestedFor.current = intentsAccountId;
    signIn();
    // `signIn` changes with the session; the account alone decides.
  }, [ctx.walletAddress, intentsAccountId, isRestoring, needsSignIn]);

  if (!ctx.walletAddress) {
    const heading = t(
      'tokens.list.confidential.connect.label',
      'Connect a wallet',
    );

    const subHeading = t(
      'tokens.list.confidential.connect.subLabel',
      'Connect a wallet to see your Confidential Intents balances.',
    );

    return walletSignIn ? (
      <TokensListPlaceholder
        hasAction
        className={className}
        heading={heading}
        subHeading={subHeading}
        actionLabel={t('submit.error.connectWallet', 'Connect wallet')}
        onClick={walletSignIn}
      />
    ) : (
      <TokensListPlaceholder
        className={className}
        heading={heading}
        subHeading={subHeading}
      />
    );
  }

  if (status === 'authorized') {
    return children;
  }

  const getSubHeading = () => {
    if (status === 'expired') {
      return t(
        'tokens.list.confidential.expired.subLabel',
        'Your session has expired. Sign the message again to see your confidential balances.',
      );
    }

    if (error && !isSignInRejection(error)) {
      return t(
        'tokens.list.confidential.error.subLabel',
        'We couldn’t verify your signature. Please try again.',
      );
    }

    // A named NEAR account signs with a key it registers on intents.near, a
    // one-off transaction the wallet asks for first if it hasn't yet.
    if (intentsAccountType === 'near') {
      return t(
        'tokens.list.confidential.sign.near.subLabel',
        'Sign a message with your wallet to see your confidential balances. The first time, your wallet may also ask you to approve a small transaction that registers your key with NEAR Intents.',
      );
    }

    return t(
      'tokens.list.confidential.sign.subLabel',
      'Sign a message with your wallet to see your confidential balances. It’s free and doesn’t move any funds.',
    );
  };

  const isPending = isRestoring || status === 'authorizing';

  return (
    <TokensListPlaceholder
      hasAction
      className={className}
      heading={t(
        'tokens.list.confidential.sign.label',
        'Unlock confidential balances',
      )}
      subHeading={getSubHeading()}
      actionLabel={
        status === 'authorizing'
          ? t(
              'tokens.list.confidential.sign.pendingAction',
              'Waiting for signature…',
            )
          : t('tokens.list.confidential.sign.action', 'Sign message')
      }
      actionState={isPending ? 'loading' : 'default'}
      onClick={signIn}
    />
  );
};
