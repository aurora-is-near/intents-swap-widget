import type { ExecutionStatus } from '@aurora-is-near/intents-connect';

import type { ManageQuoted, ManageStep } from './types';

/**
 * One repay, withdraw or Add collateral, from its button (or a restore) to done or left:
 * what every state past `idle` carries. `attempt` tags the async work
 * started for it, so a result that comes back after the user moved on is
 * dropped.
 */
export type ManageRun<I, F> = {
  attempt: number;
  /** The form input; `undefined` for one restored after a reload. */
  input?: I;
  /** The wallet it is quoted for and, until signed, may only run as. */
  wallet?: string;
  /** The accepted dry run; kept through signing, pending, done and errors. */
  quoted?: ManageQuoted<F>;
  /**
   * The user confirmed: a fresh quote (a retry's) within the accepted terms
   * runs at once instead of going back to confirm. A refresh takes it back.
   */
  confirmed: boolean;
  executionId?: string;
  /** The wallet connected when the execution was created, or found. */
  owner?: string;
  status?: ExecutionStatus;
  step: ManageStep;
  /** Signed, by this run's events (the runner's own flag is read too). */
  signed: boolean;
  /** The wallet broadcast the deposit (bridge-in): never sent again. */
  depositSent: boolean;
  /** The "taking longer" timer is running. */
  delayArmed: boolean;
};

/** What happens once the wallet's open executions are listed. */
export type ManageCheckNext = 'quote' | 'run';

/** What happens once a cancellation went through. */
export type ManageCancelNext = 'run' | 'rejected';

export type ManageState<I, F, K extends string> =
  | { kind: 'idle'; attempt: number }
  /** Listing the wallet's open executions, before a quote or a run. */
  | {
      kind: 'checking';
      run: ManageRun<I, F>;
      then: ManageCheckNext;
    }
  | { kind: 'quoting'; run: ManageRun<I, F> }
  /** The operation's last check before the accepted dry run is run. */
  | {
      kind: 'prechecking';
      run: ManageRun<I, F> & Required<Pick<ManageRun<I, F>, 'quoted'>>;
    }
  | {
      kind: 'confirm';
      run: ManageRun<I, F> & Required<Pick<ManageRun<I, F>, 'quoted'>>;
    }
  /** The wallet prompt to delete an open execution is up. */
  | {
      kind: 'cancelling';
      run: ManageRun<I, F>;
      executionId: string;
      owner?: string;
      next: ManageCancelNext;
      /** `rejected`: the declined signature, shown once it is cancelled. */
      cause?: unknown;
    }
  /** The runner creates the execution and asks for its signature. */
  | { kind: 'signing'; run: ManageRun<I, F> }
  /**
   * Signed (or found on its way). `warning`: past the "taking longer" mark.
   * `hidden`: the dialog was closed while it is tracked on.
   */
  | {
      kind: 'tracking';
      run: ManageRun<I, F>;
      warning: boolean;
      hidden: boolean;
    }
  | { kind: 'done'; run: ManageRun<I, F>; executionId: string }
  | {
      kind: 'error';
      run: ManageRun<I, F>;
      error: K;
      cause: unknown;
      step: ManageStep;
      /** `cancelDeclined`: the cancellation `RETRY` asks for again. */
      declinedCancel?: { executionId: string; next: ManageCancelNext };
    };

export const initialManageState = { kind: 'idle', attempt: 0 } as const;

export const attemptOf = (
  state: ManageState<unknown, unknown, string>,
): number => (state.kind === 'idle' ? state.attempt : state.run.attempt);

/** A run that has not started anything yet. */
export const freshRun = <I, F>(
  attempt: number,
  wallet: string | undefined,
  input?: I,
): ManageRun<I, F> => ({
  attempt,
  wallet,
  input,
  confirmed: false,
  step: 0,
  signed: false,
  depositSent: false,
  delayArmed: false,
});

/**
 * The run's execution bookkeeping cleared for a new execution; the input,
 * the accepted dry run and the confirmation stay.
 */
export const resetRun = <I, F>(
  run: ManageRun<I, F>,
  attempt = run.attempt,
): ManageRun<I, F> => ({
  ...run,
  attempt,
  executionId: undefined,
  owner: undefined,
  status: undefined,
  step: 0,
  signed: false,
  depositSent: false,
  delayArmed: false,
});
