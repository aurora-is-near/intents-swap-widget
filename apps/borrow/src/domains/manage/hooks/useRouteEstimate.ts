import { skipToken, useQuery } from '@tanstack/react-query';

import { isNoRoute, routeQuoteRequest } from '@/domains/loan/model/routes';
import { quoteRoute } from '@/domains/loan/utils/quoteRoute';
import { useDebounced } from '@/utils/useDebounced';
import type { FundingAsset } from '@/domains/wallet/types';

/** Typing, or the slider, settles before the amount is priced. */
const ESTIMATE_DEBOUNCE_MS = 400;

/** A minute-old price is good enough for a panel; the dry run re-quotes. */
const ESTIMATE_STALE_TIME_MS = 60_000;

/**
 * What a panel says its amount costs, or buys:
 * - `ok`: `amount` of the other side's token (and its dollars, when priced);
 * - `none`: 1Click has no route from the paid token to the destination;
 * - `pending`: being priced;
 * - `unknown`: nothing to price, or the price could not be read (the
 *   operation's own dry run still checks it).
 */
export type RouteEstimate =
  | { status: 'ok'; amount: bigint; usd?: number }
  | { status: 'none' }
  | { status: 'pending' }
  | { status: 'unknown' };

/**
 * The other side of `amount`, from a dry 1Click quote through the intents
 * API, as the New loan form's route checks ask, read again when the amount
 * settles:
 * - `EXACT_OUTPUT` (repay): what delivering `amount` of `destination` costs
 *   in `origin`;
 * - `EXACT_INPUT` (Add collateral): what `amount` of `origin` buys of
 *   `destination`.
 *
 * Paying with the destination itself on its chain is one to one (less the
 * service's fee, which the operation's own dry run counts).
 */
export const useRouteEstimate = ({
  swapType,
  origin,
  destination,
  amount,
  refundTo,
}: {
  swapType: 'EXACT_INPUT' | 'EXACT_OUTPUT';
  origin: FundingAsset | undefined;
  /** The loan's reserve the paid token is delivered as. */
  destination: { assetId: string };
  /** Atomic units: `origin`'s for `EXACT_INPUT`, else `destination`'s. */
  amount: bigint;
  /** The connected wallet's address. */
  refundTo: string | undefined;
}): RouteEstimate => {
  const settled = BigInt(useDebounced(amount.toString(), ESTIMATE_DEBOUNCE_MS));
  const same = origin?.assetId === destination.assetId;

  const query = useQuery({
    queryKey: [
      'route-estimate',
      swapType,
      origin?.assetId,
      destination.assetId,
      settled.toString(),
    ] as const,
    queryFn:
      origin && refundTo && settled > 0n && !same
        ? async (): Promise<RouteEstimate> => {
            try {
              const { quote } = await quoteRoute(
                routeQuoteRequest({
                  origin,
                  destinationAssetId: destination.assetId,
                  refundTo,
                  amount: settled,
                  now: Date.now(),
                  swapType,
                }),
              );

              const [other, otherUsd] =
                swapType === 'EXACT_OUTPUT'
                  ? [quote.amountIn, quote.amountInUsd]
                  : [quote.amountOut, quote.amountOutUsd];

              const usd = Number(otherUsd);

              return {
                status: 'ok',
                amount: BigInt(other),
                ...(Number.isFinite(usd) && { usd }),
              };
            } catch (error) {
              return { status: isNoRoute(error) ? 'none' : 'unknown' };
            }
          }
        : skipToken,
    staleTime: ESTIMATE_STALE_TIME_MS,
    retry: false,
  });

  if (!origin || amount <= 0n) {
    return { status: 'unknown' };
  }

  if (same) {
    return { status: 'ok', amount };
  }

  if (!refundTo) {
    return { status: 'unknown' };
  }

  // Not settled yet is pending, not unknown, so the button waits for a price
  // rather than enabling on the amount before it.
  return settled !== amount || query.data === undefined
    ? { status: 'pending' }
    : query.data;
};
