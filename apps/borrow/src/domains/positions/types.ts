/**
 * The positions screens' types: loans Borrow opened, read on-chain from each
 * market adapter (`usePositions`).
 *
 * Ratios are fractions throughout (0.5 = 50%), dollar figures are numbers.
 * A figure the source does not give is `null`, never invented.
 */

/** One reserve of a loan: collateral supplied or debt borrowed. */
export type PositionAsset = {
  /**
   * The balance's id, `<market id>:<token address>`, so totals count each
   * balance once.
   */
  id: string;
  /** Token address, lowercase. */
  address: string;
  symbol: string;
  /** Whole tokens, for display. */
  amount: number;
  /** The token's decimals. */
  decimals: number;
  /**
   * `amount` in the token's smallest unit, as last read. A repay or withdraw
   * sizes from a fresh on-chain read, never from this.
   */
  atomic: bigint;
  /** Dollar value at the market's oracle price, `null` without one. */
  usd: number | null;
};

/**
 * - `active`: debt outstanding and not close to liquidation.
 * - `at-risk`: health below `AT_RISK_HEALTH` (model/status.ts).
 * - `repaid`: no debt left, collateral still supplied.
 */
export type LoanStatus = 'active' | 'at-risk' | 'repaid';

/** One loan: every reserve one owner has in one market on one network. */
export type LoanPosition = {
  /** `<market id>:<owner>`, the same from every read. */
  id: string;
  /** `LendingMarket.provider`, such as `aave-v3`. */
  provider: string;
  /** `LendingMarket.name`, such as `Aave`. */
  providerName: string;
  /** `LendingMarket.chain`, such as `base` or `arb`. */
  network: string;
  /** Such as `Base`. */
  chainLabel: string;
  /** `LendingMarket.id`, such as `aave-v3:base`. */
  marketId: string;
  /** Such as `Aave V3` (`LendingMarket.marketName`). */
  marketName: string;
  /** The account holding the loan, lowercase. */
  owner: string;
  /**
   * Borrow can manage it (Add collateral, Repay): every loan read is one,
   * held by the user's intermediary in one of Borrow's markets.
   */
  manageable: boolean;
  /** Largest first. */
  collateral: PositionAsset[];
  /** Largest first. */
  debt: PositionAsset[];
  collateralUsd: number;
  debtUsd: number;
  /** Debt over collateral. */
  ltv: number | null;
  /** The LTV at which the loan is liquidated. */
  liquidationLtv: number | null;
  /** Health factor; `null` with no debt. */
  health: number | null;
  /** The collateral price at which the loan is liquidated. */
  liquidationPrice: { symbol: string; usd: number } | null;
  /** Debt-weighted borrow rate, not compounded. */
  borrowApr: number | null;
  interestPerYearUsd: number | null;
  status: LoanStatus;
};
