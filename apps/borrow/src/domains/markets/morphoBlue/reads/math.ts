/**
 * Morpho Blue's own maths (`MathLib`, `SharesMathLib`), in bigint, so the
 * figures match what the contract computes.
 */

export const WAD = 10n ** 18n;

/** Morpho's virtual shares and assets, which guard against share inflation. */
const VIRTUAL_SHARES = 10n ** 6n;
const VIRTUAL_ASSETS = 1n;

const SECONDS_PER_YEAR = 365n * 24n * 60n * 60n;

/** `e^(x·n) − 1` to three Taylor terms, WAD-scaled, as Morpho accrues interest. */
const wTaylorCompounded = (x: bigint, n: bigint): bigint => {
  const first = x * n;
  const second = (first * first) / (2n * WAD);
  const third = (second * first) / (3n * WAD);

  return first + second + third;
};

/** A market's totals as `Morpho.market(id)` returns them. */
export type MarketTotals = {
  totalSupplyAssets: bigint;
  totalSupplyShares: bigint;
  totalBorrowAssets: bigint;
  totalBorrowShares: bigint;
  /** Unix seconds of the last accrual. */
  lastUpdate: bigint;
};

/**
 * The totals with interest accrued up to `timestamp`, as the next call to
 * the market would accrue it (`_accrueInterest`). The stored totals stop at
 * the market's last interaction, which can be days ago; the fee's shares
 * don't change the assets, so they are left out.
 */
export const accrueInterest = (
  totals: MarketTotals,
  borrowRate: bigint,
  timestamp: bigint,
): MarketTotals => {
  const elapsed = timestamp - totals.lastUpdate;

  if (elapsed <= 0n || totals.totalBorrowAssets === 0n) {
    return totals;
  }

  const interest =
    (totals.totalBorrowAssets * wTaylorCompounded(borrowRate, elapsed)) / WAD;

  return {
    ...totals,
    totalSupplyAssets: totals.totalSupplyAssets + interest,
    totalBorrowAssets: totals.totalBorrowAssets + interest,
    lastUpdate: timestamp,
  };
};

/** Borrow shares as the assets they owe, rounded up as `repay` takes them. */
export const borrowSharesToAssets = (
  shares: bigint,
  { totalBorrowAssets, totalBorrowShares }: MarketTotals,
): bigint => {
  const numerator = shares * (totalBorrowAssets + VIRTUAL_ASSETS);
  const denominator = totalBorrowShares + VIRTUAL_SHARES;

  return (numerator + denominator - 1n) / denominator;
};

/** The adaptive curve IRM's constants (`ConstantsLib`), per second where a rate. */
const CURVE_STEEPNESS = 4n * WAD;
const ADJUSTMENT_SPEED = (50n * WAD) / SECONDS_PER_YEAR;
const TARGET_UTILIZATION = (9n * WAD) / 10n;
const INITIAL_RATE_AT_TARGET = (4n * WAD) / 100n / SECONDS_PER_YEAR;
const MIN_RATE_AT_TARGET = WAD / 1_000n / SECONDS_PER_YEAR;
const MAX_RATE_AT_TARGET = (2n * WAD) / SECONDS_PER_YEAR;

/** `x·y / WAD`, rounded toward zero (bigint division already is). */
const wMulToZero = (x: bigint, y: bigint) => (x * y) / WAD;

/**
 * The rate a loan opened at `timestamp` starts at, per second, WAD-scaled:
 * the adaptive curve IRM's end rate (`AdaptiveCurveIrm._borrowRate`), which
 * `borrowRateView` doesn't return (it gives the average since the last
 * interaction, which the market accrues by). The rate at target first adapts
 * over the time since `lastUpdate`, then the curve applies at the stored
 * utilization. The exponential is taken in floating point, as this is only
 * shown: the contract's `wExp` agrees to well within a basis point of APR.
 */
export const currentBorrowRate = (
  totals: Pick<
    MarketTotals,
    'totalSupplyAssets' | 'totalBorrowAssets' | 'lastUpdate'
  >,
  /** `AdaptiveCurveIrm.rateAtTarget(id)`: 0 for a market never touched. */
  rateAtTarget: bigint,
  timestamp: bigint,
): bigint => {
  const utilization =
    totals.totalSupplyAssets > 0n
      ? (totals.totalBorrowAssets * WAD) / totals.totalSupplyAssets
      : 0n;

  const errNormFactor =
    utilization > TARGET_UTILIZATION
      ? WAD - TARGET_UTILIZATION
      : TARGET_UTILIZATION;

  const err = ((utilization - TARGET_UTILIZATION) * WAD) / errNormFactor;

  let endRateAtTarget = INITIAL_RATE_AT_TARGET;

  if (rateAtTarget > 0n) {
    const elapsed =
      timestamp > totals.lastUpdate ? timestamp - totals.lastUpdate : 0n;

    const linearAdaptation = wMulToZero(ADJUSTMENT_SPEED, err) * elapsed;
    const adapted = BigInt(
      Math.trunc(
        Number(rateAtTarget) * Math.exp(Number(linearAdaptation) / 1e18),
      ),
    );

    const floored = adapted < MIN_RATE_AT_TARGET ? MIN_RATE_AT_TARGET : adapted;

    endRateAtTarget =
      floored > MAX_RATE_AT_TARGET ? MAX_RATE_AT_TARGET : floored;
  }

  const coeff =
    err < 0n ? WAD - (WAD * WAD) / CURVE_STEEPNESS : CURVE_STEEPNESS - WAD;

  return wMulToZero(wMulToZero(coeff, err) + WAD, endRateAtTarget);
};

/** A per-second WAD rate as a yearly fraction (0.0485 = 4.85%), not compounded. */
export const aprOf = (ratePerSecond: bigint): number =>
  Number((ratePerSecond * SECONDS_PER_YEAR * 1_000_000n) / WAD) / 1_000_000;

/** A 1e18-scaled LTV in basis points. */
export const bpsOf = (wad: bigint): number => Number((wad * 10_000n) / WAD);
