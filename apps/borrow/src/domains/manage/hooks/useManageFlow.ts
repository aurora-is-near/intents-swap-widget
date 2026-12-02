import { IN_FLIGHT_STATUSES } from '@aurora-is-near/intents-connect';
import {
  useExecution,
  useIntentsConnect,
} from '@aurora-is-near/intents-connect/react';
import { useEffect, useRef, useState } from 'react';
import type { UseExecutionResult } from '@aurora-is-near/intents-connect/react';
import type { RunnerEvent } from '@aurora-is-near/intents-connect';

import { assertNever } from '@/utils/assertNever';
import {
  forgetProgress,
  markCreated,
  markDepositSent,
  progressOf,
} from '@/domains/borrow/stores/executionProgress';
import { BORROW_DELAYED_AFTER_MS } from '@/domains/borrow/utils/classifyBorrowError';
import { useWallet } from '@/domains/wallet/hooks/useWallet';

import { initialManageState } from '../flow/state';
import { manageTransition } from '../flow/transition';
import { manageDialogStep } from '../flow/view';
import type {
  ManageEffect,
  ManageEnv,
  ManageEvent,
  RestorableExecution,
} from '../flow/events';
import type { ManageState } from '../flow/state';
import type {
  ManageDriveHow,
  ManageOps,
  ManageQuoted,
  ManageRecoveryAction,
} from '../flow/types';
import type { ManageDialogStep } from '../flow/view';

/** What one managed operation (repay, withdraw, Add collateral) brings to the flow. */
export type ManageOperation<I, F, K extends string> = ManageOps<F, K> & {
  /** The reads and the dry run(s): what to run, and the dialog's figures. */
  quote: (input: I, runner: UseExecutionResult) => Promise<ManageQuoted<F>>;
  /** What each error state's button does. */
  recoveryOf: (kind: K) => ManageRecoveryAction;
  /**
   * Checks the accepted dry run right before it runs; a rejection is the
   * run's error. Runs at once when left out.
   */
  precheck?: (input: I | undefined, quoted: ManageQuoted<F>) => Promise<void>;
};

export type ManageFlow<I, F, K extends string> = {
  state: ManageState<I, F, K>;
  /** The dialog to show; `undefined` closes it. */
  dialog: ManageDialogStep<K> | undefined;
  /** The input of the run under way; `undefined` when restored. */
  input: I | undefined;
  /** The accepted dry run's figures, kept through pending, done and errors. */
  figures: F | undefined;
  /** Reading and pricing it before the confirm dialog opens. */
  busy: boolean;
  start: (input: I) => Promise<void>;
  confirm: () => Promise<void>;
  /** The error dialog's button. */
  act: (action: ManageRecoveryAction) => Promise<void>;
  /** Closes the dialog: leaves, or tracks a signed run on out of sight. */
  close: () => Promise<void>;
  /** Picks up an execution on its way found after a reload; idle only. */
  restore: (execution: RestorableExecution) => void;
};

/**
 * A repay, withdraw or Add collateral from its button to done or an error, over the SDK's
 * `useExecution({ onEvent })`, after `useBorrowFlow`: a pure machine
 * (`flow/transition.ts`) fed events, and the effects it returns run here.
 * `operation` must be a stable object (a module constant).
 */
export const useManageFlow = <I, F, K extends string>(
  operation: ManageOperation<I, F, K>,
): ManageFlow<I, F, K> => {
  const [state, setState] = useState<ManageState<I, F, K>>(initialManageState);
  const stateRef = useRef(state);
  const { address: wallet } = useWallet();
  const { api } = useIntentsConnect();
  const latest = useRef({ api, wallet });

  latest.current = { api, wallet };

  const executionRef = useRef<UseExecutionResult | undefined>(undefined);
  const drivingRef = useRef<{ attempt: number } | undefined>(undefined);
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const runner = (): UseExecutionResult => {
    if (!executionRef.current) {
      throw new Error('useExecution has not rendered yet');
    }

    return executionRef.current;
  };

  const envNow = (): ManageEnv<F, K> => ({
    wallet: latest.current.wallet,
    runnerSigned: executionRef.current?.hasSubmittedSignature === true,
    ops: operation,
  });

  // `dispatch` and the effect runners call each other.
  // eslint-disable-next-line prefer-const
  let runEffect: (effect: ManageEffect<I, F>) => Promise<void> | void;

  const dispatch = (event: ManageEvent<I, F>): Promise<void> => {
    const { state: next, effects } = manageTransition(
      stateRef.current,
      event,
      envNow(),
    );

    if (next !== stateRef.current) {
      stateRef.current = next;
      setState(next);
    }

    const awaited = effects.flatMap((effect) => {
      const running = runEffect(effect);

      return running ? [running] : [];
    });

    return Promise.all(awaited).then(() => undefined);
  };

  const startDrive = (how: ManageDriveHow): Promise<{ id: string }> => {
    const current = runner();

    switch (how.kind) {
      case 'run':
        return current.run(how.plan);
      case 'runOut':
        return current.runOut(how.plan);
      case 'resume':
        return current.resume(how.executionId);
      case 'retryDeposit':
        return current.retryDeposit();
      default:
        return assertNever(how, 'manage drive');
    }
  };

  /** Drives the runner; its result goes to the attempt following it by then. */
  const drive = async (attempt: number, how: ManageDriveHow) => {
    const driving = { attempt };

    drivingRef.current = driving;

    let outcome: ManageEvent<I, F>;

    try {
      const { id } = await startDrive(how);

      outcome = { type: 'RUN_DONE', attempt: driving.attempt, id };
    } catch (error) {
      outcome = { type: 'RUN_FAILED', attempt: driving.attempt, error };
    }

    if (drivingRef.current === driving) {
      drivingRef.current = undefined;
    }

    await dispatch(outcome);
  };

  /** Lists the wallet's open executions; the first one holds its lock. */
  const listOpen = async (attempt: number): Promise<void> => {
    // Captured: another wallet may be connected once the list is back.
    const { wallet: owner, api: client } = latest.current;

    let outcome: ManageEvent<I, F>;

    try {
      const [open] =
        owner === undefined
          ? []
          : await client.listExecutions(owner, { status: IN_FLIGHT_STATUSES });

      outcome = {
        type: 'OPEN_LISTED',
        attempt,
        owner,
        open,
        known: open ? progressOf(owner, open.id) : undefined,
      };
    } catch (error) {
      outcome = { type: 'OPEN_FAILED', attempt, error };
    }

    await dispatch(outcome);
  };

  runEffect = (effect) => {
    switch (effect.type) {
      case 'listOpen':
        return listOpen(effect.attempt);
      case 'quote':
        return operation.quote(effect.input, runner()).then(
          (quoted) =>
            dispatch({ type: 'QUOTED', attempt: effect.attempt, quoted }),
          (error: unknown) =>
            dispatch({ type: 'QUOTE_FAILED', attempt: effect.attempt, error }),
        );
      case 'precheck':
        return Promise.resolve(
          operation.precheck?.(effect.input, effect.quoted),
        ).then(
          () => dispatch({ type: 'PRECHECKED', attempt: effect.attempt }),
          (error: unknown) =>
            dispatch({
              type: 'PRECHECK_FAILED',
              attempt: effect.attempt,
              error,
            }),
        );
      case 'drive':
        return drive(effect.attempt, effect.how);

      case 'follow': {
        const current = runner();

        // This runner still drives it: its events and result go to this
        // attempt now; a second resume would be refused.
        if (current.isBusy && current.executionId === effect.executionId) {
          drivingRef.current = { attempt: effect.attempt };
        } else {
          void drive(effect.attempt, {
            kind: 'resume',
            executionId: effect.executionId,
          });
        }

        return undefined;
      }

      case 'cancel':
        return runner()
          .cancel(effect.executionId)
          .then(
            () =>
              dispatch({
                type: 'CANCELLED',
                attempt: effect.attempt,
                executionId: effect.executionId,
              }),
            (error: unknown) =>
              dispatch({
                type: 'CANCEL_FAILED',
                attempt: effect.attempt,
                executionId: effect.executionId,
                error,
              }),
          );
      case 'armDelay':
        if (!delayTimerRef.current) {
          delayTimerRef.current = setTimeout(() => {
            delayTimerRef.current = undefined;
            void dispatch({ type: 'DELAY_ELAPSED', attempt: effect.attempt });
          }, BORROW_DELAYED_AFTER_MS);
        }

        return undefined;
      case 'clearDelay':
        clearTimeout(delayTimerRef.current);
        delayTimerRef.current = undefined;

        return undefined;
      case 'progress':
        if (effect.op === 'created') {
          markCreated(effect.wallet, effect.executionId);
        } else if (effect.op === 'depositSent') {
          markDepositSent(effect.wallet, effect.executionId);
        } else {
          forgetProgress(effect.wallet, effect.executionId);
        }

        return undefined;
      default:
        return assertNever(effect, 'manage effect');
    }
  };

  const onEvent = (event: RunnerEvent) => {
    void dispatch({
      type: 'RUNNER',
      attempt: drivingRef.current?.attempt,
      event,
    });
  };

  executionRef.current = useExecution({ onEvent });

  useEffect(() => () => clearTimeout(delayTimerRef.current), []);

  useEffect(() => {
    void dispatch({ type: 'WALLET_CHANGED' });
    // Only on a new wallet.
  }, [wallet]);

  const run = state.kind === 'idle' ? undefined : state.run;

  return {
    state,
    dialog: manageDialogStep(state, operation),
    input: run?.input,
    figures: run?.quoted?.figures,
    busy:
      state.kind === 'quoting' ||
      (state.kind === 'checking' && state.then === 'quote'),
    start: (input) => dispatch({ type: 'START', input }),
    confirm: () => dispatch({ type: 'CONFIRM' }),
    act: (action) => {
      switch (action) {
        case 'retry':
          return dispatch({ type: 'RETRY' });
        case 'refresh':
          return dispatch({ type: 'REFRESH' });
        case 'close':
          return dispatch({ type: 'CLOSE' });
        default:
          return assertNever(action, 'manage action');
      }
    },
    close: () => dispatch({ type: 'CLOSE' }),
    restore: (execution) => {
      void dispatch({
        type: 'RESTORE',
        execution,
        known: progressOf(latest.current.wallet, execution.id),
      });
    },
  };
};
