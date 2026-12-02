import type { ManageRun, ManageState } from './state';
import type { ManageOps, ManageRecoveryAction, ManageStep } from './types';

/**
 * What the pending dialog says the run waits for:
 * - `sign`: the request's signature;
 * - `deposit`: the deposit transaction, once signed (bridge-in only);
 * - `awaitingDeposit`: nothing; a deposit that may have been sent before a
 *   reload is waited for, and the wallet is not asked for it again;
 * - `working`: nothing; the service runs the rest.
 */
export type ManagePendingNote =
  | 'sign'
  | 'deposit'
  | 'awaitingDeposit'
  | 'working';

/** Which dialog a flow state shows. */
export type ManageDialogStep<K extends string> =
  | { kind: 'confirm' }
  | {
      kind: 'pending';
      active: ManageStep;
      note: ManagePendingNote;
      /** Past the "taking longer" mark: still tracked. */
      warning: boolean;
      /**
       * Nothing is asked of the user: restored after a reload, or taking
       * longer. It closes, and tracking goes on.
       */
      closable: boolean;
    }
  /** `declined`: the declined request is cleared; `previous`: an abandoned one. */
  | { kind: 'cancelling'; reason: 'declined' | 'previous' }
  | { kind: 'done' }
  | {
      kind: 'error';
      error: K;
      /** What failed: an error's details (the new payoff, …) for its words. */
      cause: unknown;
      failedAt: ManageStep;
      action: ManageRecoveryAction;
    };

const SIGNING = {
  kind: 'pending',
  active: 0,
  note: 'sign',
  warning: false,
  closable: false,
} as const;

/** What a tracked run waits for; only step 0 can wait for a deposit. */
const trackedNote = <I, F, K extends string>(
  run: ManageRun<I, F>,
  statusStep: ManageOps<F, K>['statusStep'],
): ManagePendingNote => {
  // An out-operation (withdraw) has no deposit leg, so no step for one.
  const takesDeposit = statusStep('DEPOSIT_PENDING') !== undefined;

  if (!takesDeposit || run.step > 0 || run.depositSent) {
    return 'working';
  }

  return run.input === undefined ? 'awaitingDeposit' : 'deposit';
};

/**
 * The dialog for `state`, or `undefined` while there is none: idle, the
 * reads before a confirm (the panel shows those), and a run tracked out of
 * sight.
 */
export const manageDialogStep = <I, F, K extends string>(
  state: ManageState<I, F, K>,
  {
    recoveryOf,
    statusStep,
  }: Pick<ManageOps<F, K>, 'statusStep'> & {
    recoveryOf: (kind: K) => ManageRecoveryAction;
  },
): ManageDialogStep<K> | undefined => {
  switch (state.kind) {
    case 'confirm':
      return { kind: 'confirm' };
    // Checking the wallet's lock before a run is the start of signing.
    case 'checking':
      return state.then === 'run' ? SIGNING : undefined;
    case 'prechecking':
    case 'signing':
      return SIGNING;
    case 'cancelling':
      return {
        kind: 'cancelling',
        reason: state.next === 'rejected' ? 'declined' : 'previous',
      };

    case 'tracking': {
      if (state.hidden) {
        return undefined;
      }

      const { run } = state;

      return {
        kind: 'pending',
        active: run.step,
        note: trackedNote(run, statusStep),
        warning: state.warning,
        closable: run.input === undefined || state.warning,
      };
    }

    case 'done':
      return { kind: 'done' };
    case 'error':
      return {
        kind: 'error',
        error: state.error,
        cause: state.cause,
        failedAt: state.step,
        action: recoveryOf(state.error),
      };
    default:
      return undefined;
  }
};
