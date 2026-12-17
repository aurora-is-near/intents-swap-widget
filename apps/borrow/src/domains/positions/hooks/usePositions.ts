import { useQueries } from '@tanstack/react-query';
import type { Address } from 'viem';

import { useMarketSnapshots } from '@/domains/markets/hooks/useMarketSnapshots';
import { useMarketAdapters } from '@/domains/markets/providers/MarketAdaptersProvider';
import type { MarketUserPosition } from '@/domains/markets/types';

import { positionAssetsOf, toLoanPosition } from '../model/toLoanPosition';
import { useOwnerAccounts } from './useOwnerAccounts';
import type { LoanPosition } from '../types';

/** Every positions read sits under this key, so one call refreshes them all. */
export const POSITIONS_QUERY_KEY = ['positions'] as const;

const positionQueryKey = (owner: string, marketId: string) =>
  [...POSITIONS_QUERY_KEY, owner, marketId] as const;

/**
 * A read stays fresh for 30 s and is read again every minute while the page
 * is open, and on focus: loans move with prices.
 */
const POSITIONS_STALE_TIME_MS = 30_000;
const POSITIONS_REFETCH_INTERVAL_MS = 60_000;

/**
 * A failed read is retried once: the viem client already retries each RPC
 * call.
 */
const POSITIONS_RETRY = 1;

export type Positions = {
  /**
   * - `idle`: no wallet.
   * - `pending`: nothing read yet.
   * - `error`: every read failed and nothing is known.
   * - `success`: `positions` holds what was read; `partial` says some reads
   *   failed (or the last refetch did) and the list may be incomplete.
   */
  status: 'idle' | 'pending' | 'error' | 'success';
  /** In adapter, then market order. */
  positions: LoanPosition[];
  partial: boolean;
  /** Reads the failed reads again (all of them when none failed). */
  refetch: () => void;
};

type Refetchable = { isError: boolean; refetch: () => unknown };

const refetchAll = (reads: readonly Refetchable[]) => {
  const failed = reads.filter(({ isError }) => isError);

  (failed.length > 0 ? failed : reads).forEach((read) => {
    void read.refetch();
  });
};

/**
 * The loans Borrow opened: the intermediary's position in each market of
 * each adapter, read on-chain (`readUserPosition`, one query per market)
 * and priced from the market's snapshot (`toLoanPosition`). A market whose
 * snapshot or read failed leaves the others' loans in place (`partial`).
 * An adapter without `readUserPosition` has no loans here.
 */
export const usePositions = (): Positions => {
  const adapters = useMarketAdapters();
  const owners = useOwnerAccounts();
  const markets = useMarketSnapshots();
  const { intermediary } = owners;

  const reads = intermediary
    ? markets.snapshots.flatMap((result) => {
        const adapter = adapters.find(
          ({ id }) => id === result.market.provider,
        );

        return adapter?.readUserPosition ? [{ result, adapter }] : [];
      })
    : [];

  const loaded = reads.flatMap(({ result, adapter }) =>
    result.status === 'success' && adapter.readUserPosition
      ? [{ snapshot: result.data, read: adapter.readUserPosition }]
      : [],
  );

  const queries = useQueries({
    queries: loaded.map(({ snapshot, read }) => ({
      queryKey: positionQueryKey(intermediary ?? '', snapshot.market.id),
      queryFn: (): Promise<MarketUserPosition> =>
        read(
          snapshot.market,
          (intermediary ?? '') as Address,
          positionAssetsOf(snapshot),
        ),
      retry: POSITIONS_RETRY,
      staleTime: POSITIONS_STALE_TIME_MS,
      refetchInterval: POSITIONS_REFETCH_INTERVAL_MS,
    })),
  });

  const positions = loaded.flatMap(({ snapshot }, index) => {
    const data = queries[index]?.data;
    const loan =
      data && intermediary
        ? toLoanPosition(snapshot, intermediary, data)
        : null;

    return loan ? [loan] : [];
  });

  const snapshotFailures = reads.flatMap(({ result }) =>
    result.status === 'error' ? [result] : [],
  );

  const failing: Refetchable[] = [
    ...snapshotFailures.map(({ refetch }) => ({ isError: true, refetch })),
    ...queries,
  ];

  const refetch = () => {
    if (owners.status === 'error') {
      owners.refetch();
    }

    markets.listErrors.forEach((list) => list.refetch());
    refetchAll(failing);
  };

  const base = { positions, refetch };

  if (owners.status === 'idle') {
    return { ...base, status: 'idle', partial: false };
  }

  if (owners.status === 'error') {
    return { ...base, status: 'error', partial: false };
  }

  const pending =
    owners.status === 'pending' ||
    markets.listing ||
    reads.some(({ result }) => result.status === 'pending') ||
    queries.some(({ isPending }) => isPending);

  if (pending) {
    return { ...base, status: 'pending', partial: false };
  }

  const failed =
    markets.listErrors.length +
    snapshotFailures.length +
    queries.filter(({ isError }) => isError).length;

  const total = markets.listErrors.length + reads.length;

  if (failed > 0 && failed >= total && positions.length === 0) {
    return { ...base, status: 'error', partial: false };
  }

  return { ...base, status: 'success', partial: failed > 0 };
};
