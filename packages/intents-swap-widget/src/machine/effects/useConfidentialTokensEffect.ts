import { useEffect } from 'react';

import { fireEvent } from '@/machine';
import { useUnsafeSnapshot } from '@/machine/snap';
import { useAreConfidentialTokensAvailable } from '@/hooks/useConfidentialSession';

/**
 * Keeps confidential tokens selected only while Confidential Intents is
 * available. Leaving confidential mode is handled by `confidentialModeSet`.
 */
export const useConfidentialTokensEffect = () => {
  const { ctx } = useUnsafeSnapshot();
  const areAvailable = useAreConfidentialTokensAvailable();

  const hasConfidentialToken =
    !!ctx.sourceToken?.isConfidential || !!ctx.targetToken?.isConfidential;

  useEffect(() => {
    if (hasConfidentialToken && !areAvailable) {
      fireEvent('confidentialTokensUnset', null);
    }
  }, [areAvailable, hasConfidentialToken]);
};
