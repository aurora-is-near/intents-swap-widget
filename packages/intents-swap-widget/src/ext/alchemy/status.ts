import { useCallback, useSyncExternalStore } from 'react';
import { hashKey, useQueryClient } from '@tanstack/react-query';
import type { Query } from '@tanstack/react-query';

import type { WalletAddresses } from '../../types';

/** The Alchemy balance query's key prefix (`useAlchemyBalanceIntegration`). */
export const ALCHEMY_BALANCES_QUERY = 'walletTokensBalance';

/**
 * Whether these wallets' Alchemy balance query is in error (its retries
 * exhausted): any one of them, whichever chains it covers. Read from the
 * query cache, so each set of wallets is judged by its own query, and a
 * refetch that succeeds clears it.
 */
export const isAlchemyFailedFor = (
  queries: readonly Pick<Query, 'queryKey' | 'state'>[],
  connectedWallets: WalletAddresses,
): boolean => {
  const wallets = hashKey([connectedWallets]);

  return queries.some(
    (query) =>
      query.queryKey[0] === ALCHEMY_BALANCES_QUERY &&
      query.state.status === 'error' &&
      hashKey([query.queryKey[1]]) === wallets,
  );
};

/**
 * `isAlchemyFailedFor`, kept current: while it is true, the chains Alchemy
 * covers are read over RPC instead (`getBalanceSourceForChain`), so a
 * rate-limited or revoked key, or an Alchemy outage, doesn't leave them
 * without balances.
 */
export const useAlchemyFailed = (
  connectedWallets: WalletAddresses,
): boolean => {
  const cache = useQueryClient().getQueryCache();
  const wallets = hashKey([connectedWallets]);

  const read = useCallback(
    () =>
      isAlchemyFailedFor(
        cache.findAll({ queryKey: [ALCHEMY_BALANCES_QUERY] }),
        connectedWallets,
      ),
    // `wallets` stands for `connectedWallets`, by value: a new object with
    // the same addresses doesn't re-read.
    [cache, wallets],
  );

  const subscribe = useCallback(
    (onChange: () => void) => cache.subscribe(onChange),
    [cache],
  );

  return useSyncExternalStore(subscribe, read, read);
};
