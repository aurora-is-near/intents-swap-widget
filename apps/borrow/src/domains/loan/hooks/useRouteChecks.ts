import { skipToken, useQueries } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { debugLog } from '@/utils/debug';
import type { FundingAsset } from '@/domains/wallet/types';

import { isNoRoute, routeQuoteRequest } from '../model/routes';
import { quoteRoute } from '../utils/quoteRoute';
import type { RouteCandidate, RouteStatus } from '../model/routes';

/** A route stays known this long, then is checked again when next needed. */
const ROUTE_STALE_TIME_MS = 60_000;

/**
 * A changed amount settles this long before routes are checked for it; the
 * first check of a held asset runs at once.
 */
export const ROUTE_AMOUNT_DEBOUNCE_MS = 400;

/**
 * One route's answer: `ok` when 1Click quotes it, or when the check cannot
 * tell (the borrow's own dry run still checks the route); `none` when it
 * has no route.
 */
const checkRoute = async (
  {
    origin,
    refundTo,
    amount,
  }: { origin: FundingAsset; refundTo: string; amount: bigint },
  destinationAssetId: string,
): Promise<RouteStatus> => {
  try {
    await quoteRoute(
      routeQuoteRequest({
        origin,
        destinationAssetId,
        amount,
        refundTo,
        now: Date.now(),
      }),
    );

    return 'ok';
  } catch (error) {
    if (isNoRoute(error)) {
      return 'none';
    }

    // Counted as open, but never invisible: `?debug=true` shows why the
    // check could not tell (a refused request, a timeout, a rate limit).
    debugLog('Route check could not tell', {
      originAsset: origin.assetId,
      destinationAssetId,
      error,
    });

    return 'ok';
  }
};

/** `value`, once it has stayed the same for `delayMs`. */
const useDebounced = <T>(value: T, delayMs: number): T => {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);

    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return settled;
};

/**
 * `amount` once it has stayed the same for `ROUTE_AMOUNT_DEBOUNCE_MS`, for
 * the same `assetId`; for an asset just picked (or none settled yet),
 * `amount` itself. The pair is debounced as one string, so a settled amount
 * is never read for another asset.
 */
const useSettledAmount = (
  assetId: string | undefined,
  amount: bigint,
): bigint => {
  const settled = useDebounced(
    `${assetId ?? ''}|${amount}`,
    ROUTE_AMOUNT_DEBOUNCE_MS,
  );

  const separator = settled.lastIndexOf('|');

  return settled.slice(0, separator) === (assetId ?? '')
    ? BigInt(settled.slice(separator + 1))
    : amount;
};

/**
 * The route of each candidate market (`routeQuoteRequest`): a dry 1Click
 * quote through the intents API, one per market, read again for a new
 * held asset, destination or amount (debounced); a new amount keeps the
 * last answer until its own arrives. Nothing is checked without
 * a held asset or a wallet address: every status is then absent (`pending`
 * to `routeState`, which counts nothing as checked while not connected).
 *
 * `refreshing` is set while any status shown is a previous amount's: the
 * amount is still settling, or its own check has not answered. The chosen
 * market stays on screen, but nothing should be borrowed on it yet.
 */
export const useRouteChecks = ({
  origin,
  refundTo,
  amount,
  candidates,
}: {
  /** The held balance the loan is funded with. */
  origin: FundingAsset | undefined;
  /** The connected wallet's address. */
  refundTo: string | undefined;
  /** The amount to check for, atomic (`probeAmount`). */
  amount: bigint;
  candidates: readonly RouteCandidate[];
}): { statuses: ReadonlyMap<string, RouteStatus>; refreshing: boolean } => {
  // A new amount for the same held asset waits until it settles; the first
  // check of an asset runs at once, with its own amount (never one left
  // over from the asset held before, in other decimals).
  const settledAmount = useSettledAmount(origin?.assetId, amount);
  const check =
    origin && refundTo && settledAmount > 0n
      ? { origin, refundTo, amount: settledAmount }
      : undefined;

  const results = useQueries({
    queries: candidates.map(({ destinationAssetId }) => ({
      queryKey: [
        'route',
        origin?.assetId,
        destinationAssetId,
        settledAmount.toString(),
      ] as const,
      queryFn: check ? () => checkRoute(check, destinationAssetId) : skipToken,
      staleTime: ROUTE_STALE_TIME_MS,
      retry: false,
    })),
  });

  // Each route's last answer, by held asset and destination: a new amount
  // keeps it until its own check answers, so typing does not reset the
  // chosen market. (`useQueries` starts a new key with no data.)
  const [known, setKnown] = useState<Readonly<Record<string, RouteStatus>>>({});

  const routeKey = (destinationAssetId: string) =>
    `${origin?.assetId ?? ''}|${destinationAssetId}`;

  const answers = candidates.flatMap(
    ({ destinationAssetId }, index): [string, RouteStatus][] => {
      const status = results[index]?.data;

      return status === undefined
        ? []
        : [[routeKey(destinationAssetId), status]];
    },
  );

  const answersKey = JSON.stringify(answers);

  useEffect(() => {
    const fresh = answers.filter(([key, status]) => known[key] !== status);

    if (fresh.length > 0) {
      setKnown((previous) => ({ ...previous, ...Object.fromEntries(fresh) }));
    }
    // `answers` is rebuilt each render; `answersKey` stands for it.
  }, [answersKey]);

  const statuses = new Map(
    candidates.flatMap(
      ({ marketId, destinationAssetId }, index): [string, RouteStatus][] => {
        const status =
          results[index]?.data ?? known[routeKey(destinationAssetId)];

        return check && status !== undefined ? [[marketId, status]] : [];
      },
    ),
  );

  const refreshing =
    check !== undefined &&
    (settledAmount !== amount ||
      candidates.some(
        ({ destinationAssetId }, index) =>
          results[index]?.data === undefined &&
          known[routeKey(destinationAssetId)] !== undefined,
      ));

  return { statuses, refreshing };
};
