export type ManageErrorReason =
  /** Paying costs more of the token than the wallet holds. */
  | 'insufficient'
  /** No gas on the origin chain for the deposit. */
  | 'noGas'
  /** The dry run has no `networkFee`: its amounts are gross. */
  | 'feeNotEstimated'
  /**
   * The final dry run would deliver less than the target, or the real
   * execution is worse than what the user confirmed.
   */
  | 'quoteMoved'
  /** The intermediary is not the loan's owner (another wallet). */
  | 'ownerMismatch'
  /** Repay: the loan has no debt left on-chain. */
  | 'nothingOwed'
  /** Repay: the share picked repays no whole borrow share (Morpho Blue). */
  | 'repayTooSmall'
  /** Repay: a full repay's debt grew past what was quoted, while signing. */
  | 'debtChanged'
  /** Withdraw: debt is still owed on-chain, so it would be refused. */
  | 'debtRemaining'
  /** Withdraw: nothing is supplied on-chain any more. */
  | 'nothingSupplied';

/**
 * A check or dry run before a repay, withdraw or Add collateral is signed
 * refused it. Nothing was spent.
 */
export class ManageError extends Error {
  readonly reason: ManageErrorReason;

  /** `debtChanged`: the payoff now, in dollars. */
  readonly payoffUsd?: number;

  constructor(reason: ManageErrorReason, message: string, payoffUsd?: number) {
    super(message);
    this.name = 'ManageError';
    this.reason = reason;
    this.payoffUsd = payoffUsd;
  }
}
