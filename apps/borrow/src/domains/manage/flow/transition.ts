import {
  DepositTransferError,
  isUserRejection,
  TERMINAL_STATUSES,
} from '@aurora-is-near/intents-connect';
import type {
  ExecutionStatus,
  RunnerEvent,
} from '@aurora-is-near/intents-connect';

import { isOngoingExecution } from '@/domains/borrow/stores/executionProgress';

import { attemptOf, freshRun, resetRun } from './state';
import type { ManageEffect, ManageEnv, ManageEvent } from './events';
import type {
  ManageCancelNext,
  ManageCheckNext,
  ManageRun,
  ManageState,
} from './state';
import type { ManageDriveHow, ManageStep } from './types';

/*
 * A repay, withdraw or Add collateral as a pure transition: `(state, event, env) → { state,
 * effects }`, after borrow's machine (`domains/borrow/flow/`), cut down to
 * what managing a loan needs:
 *
 *   idle → checking (open executions) → quoting → confirm → checking
 *     → [cancelling an abandoned one] → prechecking → signing → tracking
 *     → done | error
 *
 * Any other request on its way from the wallet holds its lock: the run stops
 * at `busy` (a borrow is never followed here). One abandoned (unsigned, or
 * never funded) is cancelled when the user confirms. A declined signature
 * cancels the execution it created at once, as borrow does.
 *
 * Left to borrow alone: retrying the steps over funds already waiting at
 * the intermediary, the reconnect flow, and the step diagnosis.
 */

type AnyState<I, F, K extends string> = ManageState<I, F, K>;
type Running<I, F, K extends string> = Extract<
  AnyState<I, F, K>,
  { kind: 'signing' | 'tracking' }
>;

export type ManageTransition<I, F, K extends string> = {
  state: AnyState<I, F, K>;
  effects: ManageEffect<I, F>[];
};

const stay = <I, F, K extends string>(
  state: AnyState<I, F, K>,
): ManageTransition<I, F, K> => ({ state, effects: [] });

const isTerminal = (status: ExecutionStatus | undefined) =>
  status !== undefined && TERMINAL_STATUSES.includes(status);

const isSigned = <I, F, K extends string>(
  run: ManageRun<I, F>,
  env: ManageEnv<F, K>,
) => run.signed || env.runnerSigned;

/**
 * Another wallet is connected than the run was quoted for. A wallet that
 * only dropped is not one: the runner refuses without it.
 */
const isOtherWallet = <I, F, K extends string>(
  run: ManageRun<I, F>,
  env: ManageEnv<F, K>,
) =>
  run.wallet !== undefined &&
  env.wallet !== undefined &&
  run.wallet !== env.wallet;

const maxStep = (a: ManageStep, b: number): ManageStep =>
  Math.min(2, Math.max(a, b)) as ManageStep;

/** Effects for an execution that reached a terminal status. */
const settledEffects = <I, F>(
  owner: string | undefined,
  executionId: string | undefined,
): ManageEffect<I, F>[] =>
  executionId === undefined
    ? []
    : [
        { type: 'clearDelay' },
        { type: 'progress', op: 'forget', wallet: owner, executionId },
      ];

/** Back to `idle`: nothing is cancelled (an open execution expires). */
const leave = <I, F, K extends string>(
  state: AnyState<I, F, K>,
): ManageTransition<I, F, K> => ({
  state: { kind: 'idle', attempt: attemptOf(state) + 1 },
  effects: [{ type: 'clearDelay' }],
});

const fail = <I, F, K extends string>(
  run: ManageRun<I, F>,
  error: K,
  cause: unknown,
  step: ManageStep = run.step,
): AnyState<I, F, K> => ({ kind: 'error', run, error, cause, step });

/**
 * Lists the open executions, then quotes (back to confirm, or on to run once
 * confirmed) or runs the accepted dry run.
 */
const check = <I, F, K extends string>(
  run: ManageRun<I, F>,
  then: ManageCheckNext,
): ManageTransition<I, F, K> => ({
  state: { kind: 'checking', run, then },
  effects: [{ type: 'listOpen', attempt: run.attempt }],
});

/** A new attempt over the same input and dry run, quoting it afresh. */
const requote = <I, F, K extends string>(
  run: ManageRun<I, F>,
): ManageTransition<I, F, K> => check(resetRun(run, run.attempt + 1), 'quote');

/** Reads and prices the run's input; a restored run has none. */
const quote = <I, F, K extends string>(
  state: AnyState<I, F, K>,
  run: ManageRun<I, F>,
): ManageTransition<I, F, K> =>
  run.input === undefined
    ? leave(state)
    : {
        state: { kind: 'quoting', run },
        effects: [{ type: 'quote', attempt: run.attempt, input: run.input }],
      };

/** The operation checks the accepted dry run once more, then it runs. */
const precheck = <I, F, K extends string>(
  run: ManageRun<I, F>,
): ManageTransition<I, F, K> => {
  const { quoted } = run;

  if (!quoted) {
    return stay(fail(run, 'unknown' as K, undefined, 0));
  }

  return {
    state: { kind: 'prechecking', run: { ...run, quoted } },
    effects: [
      { type: 'precheck', attempt: run.attempt, input: run.input, quoted },
    ],
  };
};

/** Runs the accepted dry run. */
const runQuoted = <I, F, K extends string>(
  run: ManageRun<I, F>,
): ManageTransition<I, F, K> => {
  if (!run.quoted) {
    return stay(fail(run, 'unknown' as K, undefined, 0));
  }

  const next = { ...resetRun(run), confirmed: true };

  return {
    state: { kind: 'signing', run: next },
    effects: [
      {
        type: 'drive',
        attempt: next.attempt,
        how: run.quoted.drive,
      },
    ],
  };
};

const cancel = <I, F, K extends string>(
  run: ManageRun<I, F>,
  executionId: string,
  owner: string | undefined,
  next: ManageCancelNext,
  cause?: unknown,
): ManageTransition<I, F, K> => ({
  state: { kind: 'cancelling', run, executionId, owner, next, cause },
  effects: [{ type: 'cancel', attempt: run.attempt, executionId }],
});

/** Tracked at `step` (never back), arming the "taking longer" timer once signed. */
const toTracking = <I, F, K extends string>(
  state: Running<I, F, K>,
  run: ManageRun<I, F>,
  step: number,
): ManageTransition<I, F, K> => {
  const arm = run.signed && !run.delayArmed;
  const next = {
    ...run,
    step: maxStep(run.step, step),
    delayArmed: run.delayArmed || arm,
  };

  return {
    state: {
      kind: 'tracking',
      run: next,
      warning: state.kind === 'tracking' && state.warning,
      hidden: state.kind === 'tracking' && state.hidden,
    },
    effects: arm ? [{ type: 'armDelay', attempt: run.attempt }] : [],
  };
};

const toDone = <I, F, K extends string>(
  run: ManageRun<I, F>,
  executionId: string,
): ManageTransition<I, F, K> => ({
  state: { kind: 'done', run: { ...run, step: 2 }, executionId },
  effects: settledEffects(run.owner, executionId),
});

const onRunnerEvent = <I, F, K extends string>(
  state: Running<I, F, K>,
  event: RunnerEvent,
  env: ManageEnv<F, K>,
): ManageTransition<I, F, K> => {
  const { run } = state;

  switch (event.type) {
    case 'created':
      return {
        state: {
          ...state,
          run: { ...run, executionId: event.executionId, owner: env.wallet },
        },
        effects: [
          {
            type: 'progress',
            op: 'created',
            wallet: env.wallet,
            executionId: event.executionId,
          },
        ],
      };
    // After the signature; `submitting` comes before it, so it is not one.
    case 'phase':
      if (event.phase === 'awaiting-deposit') {
        return toTracking(state, { ...run, signed: true }, 0);
      }

      return event.phase === 'settling'
        ? toTracking(state, { ...run, signed: true }, 1)
        : stay(state);
    case 'deposit-address':
      return toTracking(state, { ...run, signed: true }, 0);

    case 'deposit-sent': {
      const sent = { ...run, signed: true, depositSent: true };
      const moved = toTracking(state, sent, 1);

      return run.executionId === undefined
        ? moved
        : {
            ...moved,
            effects: [
              ...moved.effects,
              {
                type: 'progress',
                op: 'depositSent',
                wallet: run.owner,
                executionId: run.executionId,
              },
            ],
          };
    }

    case 'status': {
      const next = { ...run, status: event.status };

      if (event.status === 'SUCCESS' && run.executionId !== undefined) {
        return toDone(next, run.executionId);
      }

      const step = env.ops.statusStep(event.status);

      // A failed status settles when the run's promise rejects (`RUN_FAILED`).
      return step === undefined || isTerminal(event.status)
        ? stay({ ...state, run: next })
        : toTracking(state, next, step);
    }
    default:
      return stay(state);
  }
};

const isRunning = <I, F, K extends string>(
  state: AnyState<I, F, K>,
): state is Running<I, F, K> =>
  state.kind === 'signing' || state.kind === 'tracking';

/** Nothing is asked of the wallet yet, and the next step may ask. */
const isBeforeRun = <I, F, K extends string>(
  state: AnyState<I, F, K>,
): state is Extract<
  AnyState<I, F, K>,
  { kind: 'checking' | 'quoting' | 'confirm' | 'prechecking' }
> =>
  state.kind === 'checking' ||
  state.kind === 'quoting' ||
  state.kind === 'confirm' ||
  state.kind === 'prechecking';

/**
 * Tracks a signed run again: its "taking longer" timer stopped with the
 * failure, so it starts over.
 */
const trackAgain = <I, F, K extends string>(
  run: ManageRun<I, F>,
  how: ManageDriveHow,
): ManageTransition<I, F, K> => ({
  state: {
    kind: 'tracking',
    run: { ...run, delayArmed: true },
    warning: false,
    hidden: false,
  },
  effects: [
    { type: 'armDelay', attempt: run.attempt },
    { type: 'drive', attempt: run.attempt, how },
  ],
});

/** Whether an effect result is for the state's current attempt. */
const isCurrent = <I, F, K extends string>(
  state: AnyState<I, F, K>,
  attempt: number | undefined,
) => attempt !== undefined && attempt === attemptOf(state);

/**
 * The user declined the signature of an execution this run created: it
 * holds the wallet's lock, so it is cancelled at once. A declined deposit
 * transaction is not one: the execution is signed.
 */
const isDeclinedSignature = <I, F, K extends string>(
  error: unknown,
  run: ManageRun<I, F>,
  env: ManageEnv<F, K>,
) =>
  run.executionId !== undefined &&
  !isSigned(run, env) &&
  isUserRejection(error) &&
  !(error instanceof DepositTransferError);

const onRetry = <I, F, K extends string>(
  state: AnyState<I, F, K>,
  env: ManageEnv<F, K>,
): ManageTransition<I, F, K> => {
  if (state.kind !== 'error') {
    return stay(state);
  }

  const { run } = state;

  if (!isSigned(run, env) && isOtherWallet(run, env)) {
    return leave(state);
  }

  if (state.declinedCancel) {
    const { executionId, next } = state.declinedCancel;

    return cancel(run, executionId, run.owner, next);
  }

  if (state.error === 'depositRejected' && run.executionId !== undefined) {
    return trackAgain(run, { kind: 'retryDeposit' });
  }

  // Signed and still live (taking longer, or an unread failure): watch on.
  if (
    run.executionId !== undefined &&
    isSigned(run, env) &&
    !isTerminal(run.status)
  ) {
    return trackAgain(run, { kind: 'resume', executionId: run.executionId });
  }

  // Restored: there is no input to quote afresh from.
  return run.input === undefined ? leave(state) : requote(run);
};

const onClose = <I, F, K extends string>(
  state: AnyState<I, F, K>,
  env: ManageEnv<F, K>,
): ManageTransition<I, F, K> => {
  switch (state.kind) {
    case 'tracking':
      return stay({ ...state, hidden: true });

    case 'error': {
      const { run } = state;

      // Signed and live: closing keeps tracking it, out of sight. Not when
      // the deposit never left the wallet: following it would ask for the
      // deposit again, so it is left, and the next run cancels it. Nor with
      // the wallet gone: there is no one to follow it as.
      if (
        run.executionId !== undefined &&
        isSigned(run, env) &&
        !isTerminal(run.status) &&
        !(state.cause instanceof DepositTransferError) &&
        state.error !== 'walletDisconnected'
      ) {
        return {
          // Warned of, so it can be closed again once it is shown again.
          state: { kind: 'tracking', run, warning: true, hidden: true },
          effects: [
            {
              type: 'follow',
              attempt: run.attempt,
              executionId: run.executionId,
            },
          ],
        };
      }

      return leave(state);
    }

    case 'confirm':
    case 'done':
    case 'quoting':
    case 'checking':
    case 'prechecking':
      return leave(state);
    default:
      // Signing and cancelling wait for the wallet.
      return stay(state);
  }
};

/**
 * One handler per event. Each checks the event still applies to the state;
 * an effect result for an attempt the user moved on from is dropped.
 */
export const manageTransition = <I, F, K extends string>(
  state: AnyState<I, F, K>,
  event: ManageEvent<I, F>,
  env: ManageEnv<F, K>,
): ManageTransition<I, F, K> => {
  // Quoted for one wallet, it never runs as another.
  if (
    event.type !== 'START' &&
    isBeforeRun(state) &&
    isOtherWallet(state.run, env)
  ) {
    return leave(state);
  }

  switch (event.type) {
    case 'START': {
      // One request at a time: the one tracked out of sight is shown again.
      if (state.kind === 'tracking' && state.hidden) {
        return stay({ ...state, hidden: false });
      }

      if (isRunning(state) || state.kind === 'cancelling') {
        return stay(state);
      }

      const run = freshRun<I, F>(attemptOf(state) + 1, env.wallet, event.input);

      const checked = check<I, F, K>(run, 'quote');

      return {
        ...checked,
        effects: [{ type: 'clearDelay' }, ...checked.effects],
      };
    }

    case 'CONFIRM':
      return state.kind === 'confirm'
        ? check({ ...state.run, confirmed: true }, 'run')
        : stay(state);

    case 'RETRY':
      return onRetry(state, env);

    case 'REFRESH':
      if (
        (state.kind !== 'error' && state.kind !== 'confirm') ||
        state.run.input === undefined
      ) {
        return stay(state);
      }

      return isOtherWallet(state.run, env)
        ? leave(state)
        : requote({ ...state.run, confirmed: false });

    case 'CLOSE':
      return onClose(state, env);

    case 'RESTORE': {
      if (state.kind !== 'idle') {
        return stay(state);
      }

      const { execution, known } = event;
      const attempt = state.attempt + 1;
      const run: ManageRun<I, F> = {
        ...freshRun<I, F>(attempt, env.wallet),
        confirmed: true,
        executionId: execution.id,
        owner: env.wallet,
        status: execution.status,
        step: maxStep(0, env.ops.statusStep(execution.status) ?? 0),
        signed: true,
        depositSent: known?.depositSent === true,
      };

      return {
        state: { kind: 'tracking', run, warning: false, hidden: false },
        effects: [{ type: 'follow', attempt, executionId: execution.id }],
      };
    }

    case 'OPEN_LISTED': {
      if (state.kind !== 'checking' || !isCurrent(state, event.attempt)) {
        return stay(state);
      }

      const { run, then } = state;
      const { open, known } = event;

      // Listed for a wallet no longer connected: it says nothing of this one.
      if (event.owner !== env.wallet) {
        return check(run, then);
      }

      if (open && isOngoingExecution(open, known)) {
        return stay(fail(run, 'busy' as K, undefined, 0));
      }

      if (then === 'quote') {
        return quote(state, run);
      }

      // Abandoned: it blocks this one, so the wallet is asked to delete it.
      return open ? cancel(run, open.id, env.wallet, 'run') : precheck(run);
    }

    // Nothing runs unchecked; a quote alone asks nothing of the wallet.
    case 'OPEN_FAILED':
      if (state.kind !== 'checking' || !isCurrent(state, event.attempt)) {
        return stay(state);
      }

      return state.then === 'quote'
        ? quote(state, state.run)
        : stay(fail(state.run, 'checkFailed' as K, event.error, 0));

    case 'QUOTED': {
      if (state.kind !== 'quoting' || !isCurrent(state, event.attempt)) {
        return stay(state);
      }

      const { confirmed, quoted: accepted } = state.run;
      const run = { ...state.run, quoted: event.quoted };

      return confirmed &&
        accepted &&
        env.ops.withinTerms(accepted.figures, event.quoted.figures)
        ? check(run, 'run')
        : stay({ kind: 'confirm', run: { ...run, confirmed: false } });
    }

    case 'QUOTE_FAILED':
      return state.kind === 'quoting' && isCurrent(state, event.attempt)
        ? stay(
            fail(
              state.run,
              env.ops.classify(event.error, undefined),
              event.error,
              0,
            ),
          )
        : stay(state);

    case 'PRECHECKED':
      return state.kind === 'prechecking' && isCurrent(state, event.attempt)
        ? runQuoted(state.run)
        : stay(state);

    case 'PRECHECK_FAILED':
      return state.kind === 'prechecking' && isCurrent(state, event.attempt)
        ? stay(
            fail(
              state.run,
              env.ops.classify(event.error, undefined),
              event.error,
              0,
            ),
          )
        : stay(state);

    case 'RUNNER':
      return isRunning(state) && isCurrent(state, event.attempt)
        ? onRunnerEvent(state, event.event, env)
        : stay(state);

    case 'RUN_DONE':
      return isRunning(state) && isCurrent(state, event.attempt)
        ? toDone(state.run, event.id)
        : stay(state);

    case 'RUN_FAILED': {
      if (!isRunning(state) || !isCurrent(state, event.attempt)) {
        return stay(state);
      }

      const { run } = state;

      if (isDeclinedSignature(event.error, run, env)) {
        return cancel(
          run,
          run.executionId!,
          run.owner,
          'rejected',
          event.error,
        );
      }

      return {
        state: fail(
          { ...run, delayArmed: false },
          env.ops.classify(event.error, run.status),
          event.error,
        ),
        effects: isTerminal(run.status)
          ? settledEffects(run.owner, run.executionId)
          : [{ type: 'clearDelay' }],
      };
    }

    case 'CANCELLED': {
      if (
        state.kind !== 'cancelling' ||
        !isCurrent(state, event.attempt) ||
        state.executionId !== event.executionId
      ) {
        return stay(state);
      }

      const forget: ManageEffect<I, F> = {
        type: 'progress',
        op: 'forget',
        wallet: state.owner,
        executionId: state.executionId,
      };

      const next =
        state.next === 'run'
          ? precheck<I, F, K>(state.run)
          : stay<I, F, K>(
              fail(resetRun(state.run), 'rejected' as K, state.cause, 0),
            );

      return { ...next, effects: [forget, ...next.effects] };
    }

    case 'CANCEL_FAILED':
      return state.kind === 'cancelling' &&
        isCurrent(state, event.attempt) &&
        state.executionId === event.executionId
        ? stay({
            ...fail(
              state.run,
              (isUserRejection(event.error)
                ? 'cancelDeclined'
                : env.ops.classify(event.error, undefined)) as K,
              event.error,
              0,
            ),
            ...(isUserRejection(event.error) && {
              declinedCancel: {
                executionId: state.executionId,
                next: state.next,
              },
            }),
          } as AnyState<I, F, K>)
        : stay(state);

    case 'DELAY_ELAPSED':
      return state.kind === 'tracking' && isCurrent(state, event.attempt)
        ? stay({ ...state, warning: true })
        : stay(state);

    default:
      return stay(state);
  }
};
