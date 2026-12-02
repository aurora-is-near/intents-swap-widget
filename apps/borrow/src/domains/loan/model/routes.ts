import {
  IntentsApiError,
  toQuoteAssetId,
} from '@aurora-is-near/intents-connect';
import { isAddress } from 'viem';
import type { SwapQuoteRequest } from '@aurora-is-near/intents-connect';

import { BORROW_SLIPPAGE_BPS } from '@/domains/borrow/utils/plan';
import type { LendingMarket, MarketSnapshot } from '@/domains/markets/types';
import type { FundingAsset } from '@/domains/wallet/types';

import { collateralFor } from './collateral';

/*
 * Whether 1Click can bring the held asset to each market's collateral, so
 * the loan goes only where its collateral can arrive. The check is a dry
 * quote from the held asset to the collateral reserve's asset id in each
 * market that takes the collateral (ETH on Base to native ETH on Arbitrum,
 * say); it does not depend on the borrowed asset.
 */

/** One market to check: where the collateral would be delivered there. */
export type RouteCandidate = {
  marketId: string;
  /** The 1Click asset id the collateral is delivered as in that market. */
  destinationAssetId: string;
};

/**
 * A market's route: `ok` when 1Click quotes it (or the check could not tell),
 * `none` when 1Click has no route, `pending` while the quote is out.
 */
export type RouteStatus = 'ok' | 'none' | 'pending';

/** How long a route check's quote is asked to hold. */
const ROUTE_DEADLINE_MS = 10 * 60_000;

/**
 * Where a dry quote "delivers" when the wallet is not EVM: nothing is sent,
 * but 1Click wants an address on the destination chain, and every market's
 * chain is EVM. Not the burn address `0x…dEaD`: 1Click refuses it
 * ("recipient is not valid", checked 2026-11-30), which would read as a
 * check that cannot tell.
 */
const DRY_RECIPIENT = '0x0000000000000000000000000000000000000001';

/**
 * The markets to check, each once, in `collateralMarkets` order: those of
 * `snapshots` that take the collateral, with the asset id `fundingSymbol` is
 * delivered as there (the native token for a wrapped-native reserve).
 */
export const routeCandidates = (
  snapshots: readonly MarketSnapshot[],
  fundingSymbol: string,
  collateralMarkets: readonly LendingMarket[],
): RouteCandidate[] =>
  collateralMarkets.flatMap(({ id }) => {
    const snapshot = snapshots.find(({ market }) => market.id === id);
    const choice = snapshot && collateralFor(fundingSymbol, snapshot);

    return choice
      ? [{ marketId: id, destinationAssetId: choice.reserve.assetId }]
      : [];
  });

/**
 * What a route is checked for in dollars before an amount is typed: enough
 * to clear 1Click's minimums, small enough that no route is closed only
 * because the whole balance is more than it can fill.
 */
export const ROUTE_PROBE_USD = 100;

/**
 * The amount a route is checked for: the typed amount; before one is typed,
 * `ROUTE_PROBE_USD` worth of the held balance (the whole balance when it is
 * worth less, or has no 1Click price).
 */
export const probeAmount = (
  atomic: bigint,
  held: Pick<FundingAsset, 'amount' | 'usdValue'>,
): bigint => {
  if (atomic > 0n) {
    return atomic;
  }

  const { amount, usdValue } = held;

  if (usdValue === undefined || usdValue <= ROUTE_PROBE_USD) {
    return amount;
  }

  // In cents, so the bigint maths keeps the balance's precision.
  const capped =
    (amount * BigInt(ROUTE_PROBE_USD * 100)) /
    BigInt(Math.round(usdValue * 100));

  return capped > 0n ? capped : amount;
};

/** The dry quote that checks one route. `now` is in ms. */
export const routeQuoteRequest = ({
  origin,
  destinationAssetId,
  amount,
  refundTo,
  now,
  swapType = 'EXACT_INPUT',
}: {
  origin: Pick<FundingAsset, 'assetId'>;
  destinationAssetId: string;
  /** Origin units for `EXACT_INPUT`, destination units for `EXACT_OUTPUT`. */
  amount: bigint;
  /** The connected wallet, on the origin chain. */
  refundTo: string;
  now: number;
  /** `EXACT_OUTPUT` asks what delivering `amount` costs (a repay). */
  swapType?: 'EXACT_INPUT' | 'EXACT_OUTPUT';
}): SwapQuoteRequest => ({
  dry: true,
  swapType,
  // As the borrow's own quote (`buildBorrowPlan`).
  slippageTolerance: BORROW_SLIPPAGE_BPS,
  // Native NEAR is quoted as wNEAR, as the borrow's own quote does.
  originAsset: toQuoteAssetId(origin),
  depositType: 'ORIGIN_CHAIN',
  destinationAsset: destinationAssetId,
  amount: amount.toString(),
  refundTo,
  refundType: 'ORIGIN_CHAIN',
  // An EVM wallet is the recipient it would be; any other, a placeholder.
  recipient: isAddress(refundTo, { strict: false }) ? refundTo : DRY_RECIPIENT,
  recipientType: 'DESTINATION_CHAIN',
  deadline: new Date(now + ROUTE_DEADLINE_MS).toISOString(),
  quoteWaitingTimeMs: 0,
});

/** What 1Click says when it has no route, as the intents API relays it. */
const NO_ROUTE = /no liquidity|no route|not supported/i;

/**
 * Whether a failed check means 1Click has no route: a 400 whose message
 * says so ("No liquidity available"). Anything else (a timeout, a rate
 * limit, an amount too small to bridge) cannot tell, so the route counts as
 * open: the borrow's own dry run still checks it.
 */
export const isNoRoute = (error: unknown): boolean => {
  if (!(error instanceof IntentsApiError) || error.status !== 400) {
    return false;
  }

  const { body } = error;
  const message =
    body && typeof body === 'object'
      ? ((body as { message?: unknown; error?: unknown }).message ??
        (body as { error?: unknown }).error)
      : undefined;

  return NO_ROUTE.test(typeof message === 'string' ? message : error.message);
};

/** The routes together: which markets the loan can go to. */
export type RouteState = {
  /** Markets whose route is not known to be closed (`ok` or `pending`). */
  reachable: ReadonlySet<string>;
  /** Markets 1Click has no route to. */
  unreachable: string[];
  /** Markets whose check is still out. */
  pending: string[];
  /**
   * The loan's market can be shown as chosen: every market has settled and,
   * when checked, every route too.
   */
  resolved: boolean;
  /** Resolved, checked, and no market can be reached. */
  noRoute: boolean;
};

/**
 * The routes of `candidates` from their `statuses` (by market id; a missing
 * one is `pending`). Unchecked (no wallet, or no held balance to fund the
 * loan), every market counts as reachable and the routes resolve with the
 * markets.
 */
export const routeState = ({
  checked,
  marketsSettled,
  candidates,
  statuses,
}: {
  /** Routes are checked: a wallet is connected and a balance is picked. */
  checked: boolean;
  marketsSettled: boolean;
  candidates: readonly RouteCandidate[];
  statuses: ReadonlyMap<string, RouteStatus>;
}): RouteState => {
  const statusOf = (marketId: string): RouteStatus =>
    checked ? (statuses.get(marketId) ?? 'pending') : 'ok';

  const ids = candidates.map(({ marketId }) => marketId);
  const unreachable = ids.filter((id) => statusOf(id) === 'none');
  const pending = ids.filter((id) => statusOf(id) === 'pending');
  const resolved = marketsSettled && pending.length === 0;

  return {
    reachable: new Set(ids.filter((id) => statusOf(id) !== 'none')),
    unreachable,
    pending,
    resolved,
    noRoute:
      checked &&
      resolved &&
      ids.length > 0 &&
      unreachable.length === ids.length,
  };
};

/** How a pool compares with the chosen one. */
export type PoolStatus =
  /** The pool the loan goes to. */
  | 'chosen'
  /** Open to the loan, at a higher rate than the chosen pool. */
  | 'higherRate'
  /** Open to the loan at a lower rate: the chosen pool was picked. */
  | 'lowerRate'
  /** 1Click has no route to its collateral. */
  | 'noRoute'
  /** It cannot lend the loan's size now. */
  | 'lowLiquidity'
  /** The loan's LTV is above its max LTV. */
  | 'ltvTooHigh';

/** One pool the loan was compared on. */
export type PoolOption = {
  marketId: string;
  providerName: string;
  chain: string;
  chainLabel: string;
  /** Its borrow APR, as a fraction. */
  apr: number;
  status: PoolStatus;
};

/** What the route banner says about the chosen loan. */
export type RouteSummary = {
  /** The held asset; the collateral while unchecked. */
  originSymbol: string;
  borrowSymbol: string;
  /** The chain of the pool the loan goes to. */
  chain: string;
  chainLabel: string;
  /** The chosen pool's borrow APR, as a fraction. */
  apr: number;
  /**
   * The chosen pool is the best deal: open to the loan (liquidity, LTV)
   * and no open pool lends cheaper. Not when the user picked a dearer
   * provider, or no pool can lend the loan's size.
   */
  best: boolean;
  /** Every pool with the pair, the chosen one first, then by APR. */
  pools: PoolOption[];
};

/** A pool as `pairRow` gives it. */
type PoolRow = {
  market: LendingMarket;
  apr: number;
  maxLtvBps: number;
  liquidityUsd: number;
};

/** Why a pool cannot take the loan, if it cannot. */
const blockerOf = (
  row: PoolRow,
  {
    unreachable,
    loanUsd,
    ltv,
  }: {
    unreachable: readonly string[];
    loanUsd: number | undefined;
    ltv: number;
  },
): Exclude<PoolStatus, 'chosen' | 'higherRate' | 'lowerRate'> | undefined => {
  if (unreachable.includes(row.market.id)) {
    return 'noRoute';
  }

  if (loanUsd !== undefined && row.liquidityUsd < loanUsd) {
    return 'lowLiquidity';
  }

  return ltv * 100 > row.maxLtvBps ? 'ltvTooHigh' : undefined;
};

/**
 * The banner's summary once the routes resolve and a pool is chosen;
 * `undefined` otherwise. `pools` holds every pool with the pair, reachable
 * or not (`rows`), so the banner can say why each other one lost.
 */
export const routeSummary = ({
  resolved,
  selected,
  rows,
  unreachable,
  loanUsd,
  ltv,
  held,
  pair,
}: {
  resolved: boolean;
  /** The chosen pool's row. */
  selected: { market: LendingMarket; apr: number } | undefined;
  /** Every pool with the pair (`pairRow`), reachable or not. */
  rows: readonly PoolRow[];
  /** Pools 1Click has no route to (`RouteState.unreachable`). */
  unreachable: readonly string[];
  /** The loan's size in dollars; `undefined` while unknown. */
  loanUsd: number | undefined;
  /** The loan-to-value, in whole percent. */
  ltv: number;
  /** The held balance, when its routes were checked. */
  held: Pick<FundingAsset, 'symbol'> | undefined;
  pair: { collateral: string; borrow: string };
}): RouteSummary | undefined => {
  if (!resolved || !selected) {
    return undefined;
  }

  const { market, apr } = selected;
  const context = { unreachable, loanUsd, ltv };

  const statusOf = (row: PoolRow): PoolStatus => {
    if (row.market.id === market.id) {
      return 'chosen';
    }

    return (
      blockerOf(row, context) ?? (row.apr < apr ? 'lowerRate' : 'higherRate')
    );
  };

  const pools = rows
    .map(
      (row): PoolOption => ({
        marketId: row.market.id,
        providerName: row.market.name,
        chain: row.market.chain,
        chainLabel: row.market.chainLabel,
        apr: row.apr,
        status: statusOf(row),
      }),
    )
    .sort(
      (a, b) =>
        Number(b.status === 'chosen') - Number(a.status === 'chosen') ||
        a.apr - b.apr,
    );

  return {
    originSymbol: held?.symbol ?? pair.collateral,
    borrowSymbol: pair.borrow,
    chain: market.chain,
    chainLabel: market.chainLabel,
    apr,
    best:
      !rows.some(
        (row) => row.market.id === market.id && blockerOf(row, context),
      ) && !pools.some(({ status }) => status === 'lowerRate'),
    pools,
  };
};
