import type {
  ExecutionPlan,
  ExecutionStatus,
  OutOperationPlan,
} from '@aurora-is-near/intents-connect';

import type { BorrowErrorKind } from '@/domains/borrow/utils/classifyBorrowError';

/**
 * How an accepted dry run is run: a bridge-in (repay), or an out-operation
 * (withdraw), which has no deposit leg.
 */
export type ManageDrive =
  // Plans of any params: the operation built and checked them.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { kind: 'run'; plan: ExecutionPlan<any> }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | { kind: 'runOut'; plan: OutOperationPlan<any> };

/** What drives the runner: a plan, or a follow-up on the execution. */
export type ManageDriveHow =
  | ManageDrive
  | { kind: 'resume'; executionId: string }
  | { kind: 'retryDeposit' };

/** An operation's accepted dry run: what runs, and what the dialog shows. */
export type ManageQuoted<F> = { drive: ManageDrive; figures: F };

/**
 * The error states every managed operation shares: borrow's, less those only
 * a borrow step can fail with (`priceMoved`, `noLiquidity`,
 * `pairUnsupported`), which read as `unknown` here, plus:
 * - `operationFailed`: the steps failed on-chain. What had arrived for them
 *   is at the intermediary, not returned to the wallet.
 * - `amountTooSmall`: the service's fee takes more of the amount than the
 *   plan allows, so it was refused before anything was sent.
 * - `checkFailed`: the wallet's open requests could not be listed, so the
 *   run stopped before the wallet was asked for anything.
 */
export type ManageCommonErrorKind =
  | Exclude<BorrowErrorKind, 'priceMoved' | 'noLiquidity' | 'pairUnsupported'>
  | 'operationFailed'
  | 'amountTooSmall'
  | 'checkFailed';

/**
 * What an error state's button does: run again, quote afresh and confirm
 * again, or close the dialog.
 */
export type ManageRecoveryAction = 'retry' | 'refresh' | 'close';

/** What the machine asks of the operation it runs, at the moment of an event. */
export type ManageOps<F, K extends string> = {
  /** Which error state a failure is, given the execution's last status. */
  classify: (error: unknown, status: ExecutionStatus | undefined) => K;
  /** The pending step an in-flight status is drawn on; `undefined` for none. */
  statusStep: (status: ExecutionStatus) => number | undefined;
  /**
   * A fresh quote costs no more and gives no less than the one the user
   * accepted, so a retry may run it without confirming again.
   */
  withinTerms: (accepted: F, fresh: F) => boolean;
};

/** A pending step: 0 sign (and deposit), 1 the middle step, 2 the last. */
export type ManageStep = 0 | 1 | 2;
