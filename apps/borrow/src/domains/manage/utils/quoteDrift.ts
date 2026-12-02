/**
 * How far the real execution may move from the dry run the user confirmed,
 * in basis points (0.5%). The dialog shows the bound, and the run refuses
 * anything past it before the wallet signs.
 */
const QUOTE_DRIFT_BPS = 50n;

const BPS = 10_000n;

/** The most `amount` may grow to, rounded down. */
export const driftUp = (amount: bigint): bigint =>
  (amount * (BPS + QUOTE_DRIFT_BPS)) / BPS;

/** The least `amount` may shrink to, rounded down. */
export const driftDown = (amount: bigint): bigint =>
  (amount * (BPS - QUOTE_DRIFT_BPS)) / BPS;
