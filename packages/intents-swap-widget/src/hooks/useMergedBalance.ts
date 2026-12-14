import { useMemo } from 'react';

import { useWalletBalance } from './useWalletBalance';
import { useIntentsBalance } from './useIntentsBalance';
import { useConfidentialBalance } from './useConfidentialBalance';
import { useConfig } from '../config';

export const useMergedBalance = () => {
  const { connectedWallets } = useConfig();
  const { intentBalances } = useIntentsBalance();
  const { confidentialBalances } = useConfidentialBalance();
  const { walletBalance } = useWalletBalance(connectedWallets);

  const mergedBalance = useMemo(
    () => ({ ...walletBalance, ...intentBalances, ...confidentialBalances }),
    [walletBalance, intentBalances, confidentialBalances],
  );

  return { mergedBalance };
};
