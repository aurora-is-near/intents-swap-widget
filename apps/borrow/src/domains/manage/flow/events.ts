import type { Execution, RunnerEvent } from '@aurora-is-near/intents-connect';

import type { ExecutionProgress } from '@/domains/borrow/stores/executionProgress';

import type { ManageDriveHow, ManageOps, ManageQuoted } from './types';

/** An execution on its way found after a reload. */
export type RestorableExecution = Pick<Execution, 'id' | 'status'>;

/**
 * What moves the machine. User events come from the hook's methods; the
 * rest are the results of effects (`ManageEffect`), tagged with the
 * `attempt` that started them.
 */
export type ManageEvent<I, F> =
  // The user.
  | { type: 'START'; input: I }
  | { type: 'CONFIRM' }
  | { type: 'RETRY' }
  | { type: 'REFRESH' }
  | { type: 'CLOSE' }
  /** The connected wallet changed: what was quoted for another one is left. */
  | { type: 'WALLET_CHANGED' }
  | {
      type: 'RESTORE';
      execution: RestorableExecution;
      known: ExecutionProgress | undefined;
    }
  // Effect results.
  | {
      type: 'OPEN_LISTED';
      attempt: number;
      /** The wallet listed, whose progress `known` is. */
      owner: string | undefined;
      open: Execution | undefined;
      known: ExecutionProgress | undefined;
    }
  | { type: 'OPEN_FAILED'; attempt: number; error: unknown }
  | { type: 'QUOTED'; attempt: number; quoted: ManageQuoted<F> }
  | { type: 'QUOTE_FAILED'; attempt: number; error: unknown }
  | { type: 'PRECHECKED'; attempt: number }
  | { type: 'PRECHECK_FAILED'; attempt: number; error: unknown }
  | { type: 'RUNNER'; attempt: number | undefined; event: RunnerEvent }
  | { type: 'RUN_DONE'; attempt: number; id: string }
  | { type: 'RUN_FAILED'; attempt: number; error: unknown }
  | { type: 'CANCELLED'; attempt: number; executionId: string }
  | {
      type: 'CANCEL_FAILED';
      attempt: number;
      executionId: string;
      error: unknown;
    }
  | { type: 'DELAY_ELAPSED'; attempt: number };

/** What the transition reads from outside, at the moment of the event. */
export type ManageEnv<F, K extends string> = {
  wallet: string | undefined;
  /** The runner submitted the signature (`hasSubmittedSignature`). */
  runnerSigned: boolean;
  ops: ManageOps<F, K>;
};

/** What the machine asks the hook to do: data only. */
export type ManageEffect<I, F> =
  /** List the wallet's open executions → `OPEN_LISTED` / `OPEN_FAILED`. */
  | { type: 'listOpen'; attempt: number }
  /** The operation's reads and dry runs → `QUOTED` / `QUOTE_FAILED`. */
  | { type: 'quote'; attempt: number; input: I }
  /**
   * The operation's last check of the accepted dry run, right before it
   * runs (repay: the debt read again) → `PRECHECKED` / `PRECHECK_FAILED`.
   */
  | {
      type: 'precheck';
      attempt: number;
      input: I | undefined;
      quoted: ManageQuoted<F>;
    }
  /** Drive the runner → `RUNNER` events, then `RUN_DONE` / `RUN_FAILED`. */
  | { type: 'drive'; attempt: number; how: ManageDriveHow }
  /** Follow an execution this run did not start (attach, or resume). */
  | { type: 'follow'; attempt: number; executionId: string }
  /** Delete an execution with the wallet's signature → `CANCELLED` / `CANCEL_FAILED`. */
  | { type: 'cancel'; attempt: number; executionId: string }
  | { type: 'armDelay'; attempt: number }
  | { type: 'clearDelay' }
  | {
      type: 'progress';
      op: 'created' | 'depositSent' | 'forget';
      wallet: string | undefined;
      executionId: string;
    };
