/**
 * How much debt token a repay asks 1Click to deliver (`EXACT_OUTPUT`), before
 * the service's fee is added on top (`previewRepay`).
 *
 * - Partial: that share of the debt, rounded down. All of it is repaid.
 * - Full: the debt plus the interest it can accrue in
 *   `REPAY_INTEREST_BUFFER_S`, plus one unit. Aave caps a repay at the debt
 *   (`paybackAmount = min(amount, debt)`), so the debt is cleared even if the
 *   run settles a while later, and what is left over (cents at most) stays
 *   at the intermediary.
 */

/** Interest a full repay covers ahead: the run settling up to 2 h later. */
const REPAY_INTEREST_BUFFER_S = 2n * 60n * 60n;

const YEAR_S = 365n * 24n * 60n * 60n;

/** Rates as parts per million, so the bigint maths keeps their precision. */
const PPM = 1_000_000n;

/** `a / b`, rounded up. */
const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;

export type RepayTarget = {
  /** Debt-token atomic units the intermediary must receive. */
  target: bigint;
  /** It clears the debt. */
  full: boolean;
};

export const repayTarget = ({
  debt,
  pct,
  variableBorrowApr,
}: {
  /** The variable debt, atomic, as read on-chain. */
  debt: bigint;
  /** Whole percent of the debt, 1 to 100. */
  pct: number;
  /** As a fraction (0.0485 = 4.85%). */
  variableBorrowApr: number;
}): RepayTarget => {
  if (pct >= 100) {
    const rate = BigInt(Math.ceil(Math.max(0, variableBorrowApr) * 1e6));
    const buffer = ceilDiv(debt * rate * REPAY_INTEREST_BUFFER_S, PPM * YEAR_S);

    return { target: debt + buffer + 1n, full: true };
  }

  const bps = BigInt(Math.max(0, Math.round(pct * 100)));

  return { target: (debt * bps) / 10_000n, full: false };
};

/**
 * A repay where the protocol holds the debt in borrow shares (Morpho Blue),
 * which reverts on a repay above the debt rather than capping it. So it
 * always goes by shares: all of them to clear the debt, else that share of
 * them, rounded down. Shares don't grow with interest, so the target is what
 * they owe, rounded up, plus the full repay's interest buffer and one unit;
 * the protocol takes their value and the rest stays at the intermediary.
 */
export const repayBySharesTarget = ({
  debt,
  borrowShares,
  pct,
  variableBorrowApr,
}: {
  /** What the shares owe now, atomic, as read on-chain. */
  debt: bigint;
  /** The debt's borrow shares, as read on-chain. */
  borrowShares: bigint;
  /** Whole percent of the debt, 1 to 100. */
  pct: number;
  /** As a fraction (0.0485 = 4.85%). */
  variableBorrowApr: number;
}): RepayTarget & {
  /** The borrow shares to repay. */
  shares: bigint;
  /** The debt they repay now, atomic. */
  owed: bigint;
} => {
  const full = pct >= 100;
  const bps = BigInt(Math.max(0, Math.round(pct * 100)));
  const shares = full ? borrowShares : (borrowShares * bps) / 10_000n;
  const owed =
    full || borrowShares === 0n ? debt : ceilDiv(debt * shares, borrowShares);

  const { target } = repayTarget({ debt: owed, pct: 100, variableBorrowApr });

  return { target, full, shares, owed };
};
