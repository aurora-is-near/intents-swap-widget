import { IntentsConnectProvider } from '@aurora-is-near/intents-connect/react';
import type { ReactNode } from 'react';

import { ALCHEMY_API_KEY, intentsApi, intentsConnectApi } from '@/config';

import { useWallet } from '../hooks/useWallet';

/**
 * `IntentsConnectProvider` with the app's API clients (`intentsConnectApi`,
 * which sends the Intents Connect API key, and `intentsApi`, which the
 * account hooks such as `useWalletBalances` read through) and the connected
 * wallet (any family), `null` while disconnected. With `ALCHEMY_API_KEY`,
 * `useWalletBalances` reads EVM and Solana balances through Alchemy, and
 * public RPCs for the rest (or when Alchemy fails). Must sit inside
 * `WalletSessionProvider`, whose session `useWallet` reads.
 *
 * The runner's auto-cancel on a declined signature is off: `useBorrowFlow`
 * cancels the execution itself, so its dialog can explain the second wallet
 * prompt before it opens.
 */
export function IntentsConnectWalletProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { wallet } = useWallet();

  return (
    <IntentsConnectProvider
      alchemyApiKey={ALCHEMY_API_KEY}
      api={intentsConnectApi}
      autoCancelOnSignatureRejection={false}
      intentsApi={intentsApi}
      wallet={wallet ?? null}>
      {children}
    </IntentsConnectProvider>
  );
}
