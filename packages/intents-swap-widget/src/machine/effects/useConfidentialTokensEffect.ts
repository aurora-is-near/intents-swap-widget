import { useEffect } from 'react';

import { fireEvent } from '@/machine';
import { useUnsafeSnapshot } from '@/machine/snap';
import {
  useAreConfidentialTokensAvailable,
  useAutoConfidentialSignIn,
} from '@/hooks/useConfidentialSession';

type Props = {
  /**
   * Ask the user to sign in to Confidential Intents when they connect a
   * wallet in confidential mode: for widgets that offer the network.
   */
  isSignInOnConnectEnabled: boolean;
};

/**
 * Keeps confidential tokens selected only while Confidential Intents is
 * available, and asks the user to sign in when they connect a wallet if
 * `isSignInOnConnectEnabled`. Leaving confidential mode is handled by
 * `confidentialModeSet`.
 */
export const useConfidentialTokensEffect = ({
  isSignInOnConnectEnabled,
}: Props) => {
  const { ctx } = useUnsafeSnapshot();
  const areAvailable = useAreConfidentialTokensAvailable();

  useAutoConfidentialSignIn(isSignInOnConnectEnabled && areAvailable);

  const hasConfidentialToken =
    !!ctx.sourceToken?.isConfidential || !!ctx.targetToken?.isConfidential;

  useEffect(() => {
    if (hasConfidentialToken && !areAvailable) {
      fireEvent('confidentialTokensUnset', null);
    }
  }, [areAvailable, hasConfidentialToken]);
};
