/**
 * What the user can fund a loan with: their wallet's non-zero balances.
 *
 * Two price sources, on purpose:
 * - Balances and the USD value of held assets come from the Intents Connect
 *   SDK hooks (`useWalletBalances`, `useSupportedTokens`), priced by 1Click.
 *   An arbitrary held asset has no Aave oracle price.
 * - Loan figures (borrow amount, max LTV, liquidation price, health) use the
 *   Aave oracle prices in the market snapshot (`useMarketSnapshots`), because
 *   those are what the Pool enforces.
 * The two can disagree slightly; the form's figures are estimates until a
 * quote.
 *
 * Wallet balances only: balances in the NEAR Intents account
 * (`useIntentsBalances`) are left out for now.
 *
 * Polling: the SDK re-reads the balances every
 * `WALLET_BALANCES_REFRESH_MS` while a wallet is connected, the page is
 * mounted and the tab is visible, with one request in flight per wallet, and
 * drops a response for a wallet that is no longer current. This hook adds a
 * read when the tab becomes visible again, and keeps a background refresh
 * silent: once the current wallet's balances have loaded, a refresh that
 * runs or fails still reports `'ready'` with the last balances.
 */
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  IntentsConnectContext,
  useSupportedTokens,
  useWalletBalances,
} from '@aurora-is-near/intents-connect/react';

import { toFundingAssets } from '@/utils/toFundingAssets';

import type { FundingAssets } from '../types';

const STATUS = {
  idle: 'idle',
  loading: 'loading',
  success: 'ready',
  error: 'error',
} as const;

/**
 * How often the wallet balances are read again while the page is open, in
 * milliseconds. Not decided yet: 30 seconds is the suggested default.
 */
export const WALLET_BALANCES_REFRESH_MS = 30_000;

export const useFundingAssets = (): FundingAssets => {
  const wallet = useWalletBalances({
    refreshIntervalMs: WALLET_BALANCES_REFRESH_MS,
  });

  const supported = useSupportedTokens();

  // The wallet the balances belong to; `undefined` while disconnected. Read
  // from the context rather than `useIntentsAccount`, which throws outside
  // the provider: without one there is no wallet, as while disconnected.
  const connector = useContext(IntentsConnectContext)?.wallet;
  const address = connector?.getAddress();
  const walletId =
    connector && address
      ? `${connector.signingStandard}:${address}`
      : undefined;

  // The wallet whose balances have loaded at least once, recorded while
  // rendering the success so it is in place before the next refresh starts.
  const [loadedFor, setLoadedFor] = useState<string>();

  if (wallet.status === 'success' && walletId && loadedFor !== walletId) {
    setLoadedFor(walletId);
  }

  const hasLoaded = walletId !== undefined && loadedFor === walletId;
  const silent =
    hasLoaded && (wallet.status === 'loading' || wallet.status === 'error');

  const status = silent ? STATUS.success : STATUS[wallet.status];

  // Unknown until the list loads: nothing is marked unavailable meanwhile.
  const origins =
    supported.status === 'success' ? supported.origins : undefined;

  const rows = useMemo(
    () => toFundingAssets(wallet.balances, wallet.tokens, origins),
    [wallet.balances, wallet.tokens, origins],
  );

  const unreadChains = useMemo(
    () => Object.keys(wallet.errors),
    [wallet.errors],
  );

  const { refresh: refreshWallet } = wallet;
  const refresh = useCallback(() => {
    void refreshWallet();
  }, [refreshWallet]);

  // The SDK's `refresh` is a new function on every render: the listener
  // reads the latest one rather than re-subscribing each time.
  const refreshRef = useRef(refreshWallet);

  useEffect(() => {
    refreshRef.current = refreshWallet;
  });

  // The SDK skips its ticks while the tab is hidden; read once on return so
  // the balances are current at once. A read already in flight is shared.
  useEffect(() => {
    if (!walletId) {
      return undefined;
    }

    const onVisibilityChange = () => {
      if (!document.hidden) {
        void refreshRef.current();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);

    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [walletId]);

  return { rows, unreadChains, status, refresh };
};
