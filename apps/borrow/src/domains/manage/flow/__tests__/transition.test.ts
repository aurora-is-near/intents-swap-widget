import {
  DepositTransferError,
  GuardError,
} from '@aurora-is-near/intents-connect';
import { describe, expect, it } from 'vitest';
import type { Execution } from '@aurora-is-near/intents-connect';

import { dryExecution } from '@/tests/executionFixtures';

import { freshRun, initialManageState } from '../state';
import { manageTransition } from '../transition';
import { manageDialogStep } from '../view';
import type { ManageEnv, ManageEvent } from '../events';
import type { ManageState } from '../state';
import type { ManageQuoted } from '../types';

type Input = { pct: number };
type Figures = { pay: string };
type Kind =
  | 'rejected'
  | 'busy'
  | 'cancelDeclined'
  | 'unknown'
  | 'debtChanged'
  | 'depositRejected'
  | 'walletDisconnected'
  | 'checkFailed';

type State = ManageState<Input, Figures, Kind>;
type Event = ManageEvent<Input, Figures>;

const WALLET = '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21';
const EXEC = 'exec-1';
const OTHER = 'exec-0';
const INPUT: Input = { pct: 100 };

// The machine only carries the plan through.
const QUOTED = {
  drive: { kind: 'run', plan: { id: 'repay' } },
  figures: { pay: '1,200 USDC' },
} as unknown as ManageQuoted<Figures>;

const OUT_QUOTED = {
  drive: { kind: 'runOut', plan: { id: 'withdraw' } },
  figures: { pay: '0.25 ETH' },
} as unknown as ManageQuoted<Figures>;

const REJECTION = Object.assign(new Error('User rejected the request.'), {
  code: 4001,
});

const env = (
  overrides: Partial<ManageEnv<Figures, Kind>> = {},
): ManageEnv<Figures, Kind> => ({
  wallet: WALLET,
  runnerSigned: false,
  ops: {
    withinTerms: (accepted, fresh) => accepted.pay === fresh.pay,
    classify: (error) =>
      error instanceof Error && error.message === 'debt'
        ? 'debtChanged'
        : 'unknown',
    statusStep: (status) =>
      ({ DEPOSIT_PENDING: 0, DEPOSIT_PROCESSING: 1, OPERATION_PENDING: 2 })[
        status as string
      ],
  },
  ...overrides,
});

const steps = (state: State, events: Event[], e = env()) =>
  events.reduce(
    (acc, event) => {
      const next = manageTransition(acc.state, event, e);

      return { state: next.state, effects: [...acc.effects, ...next.effects] };
    },
    {
      state,
      effects: [] as ReturnType<
        typeof manageTransition<Input, Figures, Kind>
      >['effects'],
    },
  );

const open = (
  status: Execution['status'],
  messageSigned: boolean,
): Execution => {
  const base = dryExecution();

  return {
    ...base,
    id: OTHER,
    status,
    details: { ...base.details, messageSigned },
  };
};

/** Through the checks and the quote, to the confirm dialog (attempt 1). */
const toConfirm = (quoted = QUOTED) =>
  steps(initialManageState, [
    { type: 'START', input: INPUT },
    {
      type: 'OPEN_LISTED',
      attempt: 1,
      owner: WALLET,
      open: undefined,
      known: undefined,
    },
    { type: 'QUOTED', attempt: 1, quoted },
  ]).state;

/** Confirmed and the runner driving it (attempt 1). */
const toSigning = (quoted = QUOTED) =>
  steps(toConfirm(quoted), [
    { type: 'CONFIRM' },
    {
      type: 'OPEN_LISTED',
      attempt: 1,
      owner: WALLET,
      open: undefined,
      known: undefined,
    },
    { type: 'PRECHECKED', attempt: 1 },
  ]);

const RECOVERY: Record<Kind, 'retry' | 'refresh' | 'close'> = {
  debtChanged: 'refresh',
  rejected: 'retry',
  busy: 'close',
  cancelDeclined: 'retry',
  unknown: 'close',
  depositRejected: 'retry',
  walletDisconnected: 'close',
  checkFailed: 'retry',
};

const view = {
  recoveryOf: (kind: Kind) => RECOVERY[kind],
  statusStep: env().ops.statusStep,
};

describe('manageTransition', () => {
  it('checks the wallet, quotes, then confirms', () => {
    const { state, effects } = steps(initialManageState, [
      { type: 'START', input: INPUT },
      {
        type: 'OPEN_LISTED',
        attempt: 1,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
    ]);

    expect(state).toMatchObject({ kind: 'quoting', run: { confirmed: false } });
    expect(effects).toContainEqual({ type: 'listOpen', attempt: 1 });
    expect(effects).toContainEqual({ type: 'quote', attempt: 1, input: INPUT });
    expect(toConfirm()).toMatchObject({
      kind: 'confirm',
      run: { quoted: QUOTED },
    });
  });

  it('runs the accepted plan once the wallet is checked again at Confirm', () => {
    const { state, effects } = toSigning();

    expect(state).toMatchObject({ kind: 'signing', run: { confirmed: true } });
    expect(effects).toContainEqual({
      type: 'drive',
      attempt: 1,
      how: QUOTED.drive,
    });
  });

  it('tracks the runner to done, and forgets its progress', () => {
    const { state, effects } = steps(toSigning().state, [
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'created', executionId: EXEC },
      },
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'phase', phase: 'awaiting-deposit' },
      },
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'deposit-sent', txHash: '0x1' } as never,
      },
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'status', status: 'OPERATION_PENDING' },
      },
      { type: 'RUN_DONE', attempt: 1, id: EXEC },
    ]);

    expect(state).toMatchObject({ kind: 'done', executionId: EXEC });
    expect(effects).toContainEqual({ type: 'armDelay', attempt: 1 });
    expect(effects).toContainEqual({
      type: 'progress',
      op: 'depositSent',
      wallet: WALLET,
      executionId: EXEC,
    });
    expect(effects).toContainEqual({
      type: 'progress',
      op: 'forget',
      wallet: WALLET,
      executionId: EXEC,
    });
  });

  it('draws each step: the deposit, then the service working', () => {
    const signed = steps(toSigning().state, [
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'created', executionId: EXEC },
      },
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'phase', phase: 'awaiting-deposit' },
      },
    ]).state;

    expect(manageDialogStep(signed, view)).toEqual({
      kind: 'pending',
      active: 0,
      note: 'deposit',
      warning: false,
      closable: false,
    });

    const bridging = steps(signed, [
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'status', status: 'DEPOSIT_PROCESSING' },
      },
    ]).state;

    expect(manageDialogStep(bridging, view)).toMatchObject({
      active: 1,
      note: 'working',
    });
  });

  it('never waits for a deposit on an out-operation', () => {
    const settling = steps(toSigning(OUT_QUOTED).state, [
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'created', executionId: EXEC },
      },
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'phase', phase: 'settling' },
      },
    ]).state;

    expect(manageDialogStep(settling, view)).toMatchObject({
      active: 1,
      note: 'working',
    });
  });

  it('is busy while another request is on its way', () => {
    const { state } = steps(initialManageState, [
      { type: 'START', input: INPUT },
      {
        type: 'OPEN_LISTED',
        attempt: 1,
        owner: WALLET,
        open: open('DEPOSIT_PROCESSING', true),
        known: undefined,
      },
    ]);

    expect(state).toMatchObject({ kind: 'error', error: 'busy' });
  });

  it('quotes over an abandoned request, and cancels it at Confirm', () => {
    const abandoned = open('CREATED', false);
    const quoted = steps(initialManageState, [
      { type: 'START', input: INPUT },
      {
        type: 'OPEN_LISTED',
        attempt: 1,
        owner: WALLET,
        open: abandoned,
        known: undefined,
      },
      { type: 'QUOTED', attempt: 1, quoted: QUOTED },
      { type: 'CONFIRM' },
      {
        type: 'OPEN_LISTED',
        attempt: 1,
        owner: WALLET,
        open: abandoned,
        known: undefined,
      },
    ]);

    expect(quoted.state).toMatchObject({
      kind: 'cancelling',
      executionId: OTHER,
      next: 'run',
    });
    expect(manageDialogStep(quoted.state, view)).toEqual({
      kind: 'cancelling',
      reason: 'previous',
    });

    const ran = steps(quoted.state, [
      { type: 'CANCELLED', attempt: 1, executionId: OTHER },
      { type: 'PRECHECKED', attempt: 1 },
    ]);

    expect(ran.state).toMatchObject({ kind: 'signing' });
    expect(ran.effects).toContainEqual(
      expect.objectContaining({ type: 'drive', how: QUOTED.drive }),
    );
  });

  it('cancels the request a declined signature left, then says it was rejected', () => {
    const declined = steps(toSigning().state, [
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'created', executionId: EXEC },
      },
      { type: 'RUN_FAILED', attempt: 1, error: REJECTION },
    ]);

    expect(declined.state).toMatchObject({
      kind: 'cancelling',
      executionId: EXEC,
      next: 'rejected',
    });

    const { state } = steps(declined.state, [
      { type: 'CANCELLED', attempt: 1, executionId: EXEC },
    ]);

    expect(state).toMatchObject({
      kind: 'error',
      error: 'rejected',
      cause: REJECTION,
    });
    expect(manageDialogStep(state, view)).toMatchObject({
      kind: 'error',
      action: 'retry',
    });
  });

  it('asks for a declined cancellation again on retry', () => {
    const declined = steps(toSigning().state, [
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'created', executionId: EXEC },
      },
      { type: 'RUN_FAILED', attempt: 1, error: REJECTION },
      {
        type: 'CANCEL_FAILED',
        attempt: 1,
        executionId: EXEC,
        error: REJECTION,
      },
    ]);

    expect(declined.state).toMatchObject({
      kind: 'error',
      error: 'cancelDeclined',
    });

    const { state, effects } = steps(declined.state, [{ type: 'RETRY' }]);

    expect(state).toMatchObject({ kind: 'cancelling', executionId: EXEC });
    expect(effects).toContainEqual({
      type: 'cancel',
      attempt: 1,
      executionId: EXEC,
    });
  });

  it('re-quotes and runs a confirmed request on retry', () => {
    const rejected = steps(toSigning().state, [
      { type: 'RUN_FAILED', attempt: 1, error: REJECTION },
    ]).state;

    const { state, effects } = steps(rejected, [
      { type: 'RETRY' },
      {
        type: 'OPEN_LISTED',
        attempt: 2,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
      { type: 'QUOTED', attempt: 2, quoted: QUOTED },
      {
        type: 'OPEN_LISTED',
        attempt: 2,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
      { type: 'PRECHECKED', attempt: 2 },
    ]);

    expect(state).toMatchObject({ kind: 'signing', run: { attempt: 2 } });
    expect(effects).toContainEqual(
      expect.objectContaining({ type: 'drive', attempt: 2 }),
    );
  });

  it('confirms again on retry once the terms changed', () => {
    const rejected = steps(toSigning().state, [
      { type: 'RUN_FAILED', attempt: 1, error: REJECTION },
    ]).state;

    const dearer = { ...QUOTED, figures: { pay: '1,300 USDC' } };
    const { state, effects } = steps(rejected, [
      { type: 'RETRY' },
      {
        type: 'OPEN_LISTED',
        attempt: 2,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
      { type: 'QUOTED', attempt: 2, quoted: dearer },
    ]);

    expect(state).toMatchObject({
      kind: 'confirm',
      run: { attempt: 2, confirmed: false, quoted: dearer },
    });
    expect(effects).not.toContainEqual(
      expect.objectContaining({ type: 'drive' }),
    );
  });

  it('leaves what was quoted for a wallet no longer connected', () => {
    const other = env({ wallet: '0xother' });

    expect(steps(toConfirm(), [{ type: 'CONFIRM' }], other)).toMatchObject({
      state: { kind: 'idle' },
      effects: [{ type: 'clearDelay' }],
    });
    expect(
      steps(toConfirm(), [{ type: 'WALLET_CHANGED' }], other).state.kind,
    ).toBe('idle');
    // Only dropped, or the same one: it stays.
    expect(
      steps(
        toConfirm(),
        [{ type: 'WALLET_CHANGED' }],
        env({ wallet: undefined }),
      ).state.kind,
    ).toBe('confirm');
    expect(steps(toConfirm(), [{ type: 'WALLET_CHANGED' }]).state.kind).toBe(
      'confirm',
    );
  });

  it('never retries an unsigned run as another wallet', () => {
    const rejected = steps(toSigning().state, [
      { type: 'RUN_FAILED', attempt: 1, error: REJECTION },
    ]).state;

    const other = env({ wallet: '0xother' });

    expect(steps(rejected, [{ type: 'RETRY' }], other).state.kind).toBe('idle');
    expect(steps(rejected, [{ type: 'REFRESH' }], other).state.kind).toBe(
      'idle',
    );
  });

  it('lists again when the list is of another wallet', () => {
    const { state, effects } = steps(toConfirm(), [
      { type: 'CONFIRM' },
      {
        type: 'OPEN_LISTED',
        attempt: 1,
        owner: undefined,
        open: undefined,
        known: undefined,
      },
    ]);

    expect(state).toMatchObject({ kind: 'checking', then: 'run' });
    expect(effects).toEqual([
      { type: 'listOpen', attempt: 1 },
      { type: 'listOpen', attempt: 1 },
    ]);
  });

  it('stops a confirmed run whose open requests can’t be listed', () => {
    const failed = steps(toConfirm(), [
      { type: 'CONFIRM' },
      { type: 'OPEN_FAILED', attempt: 1, error: new Error('offline') },
    ]);

    expect(failed.state).toMatchObject({ kind: 'error', error: 'checkFailed' });
    expect(failed.effects).toEqual([{ type: 'listOpen', attempt: 1 }]);

    expect(steps(failed.state, [{ type: 'RETRY' }]).state).toMatchObject({
      kind: 'checking',
      then: 'quote',
    });
  });

  it('still quotes when the first list fails: nothing runs on it', () => {
    expect(
      steps(initialManageState, [
        { type: 'START', input: INPUT },
        { type: 'OPEN_FAILED', attempt: 1, error: new Error('offline') },
      ]).state.kind,
    ).toBe('quoting');
  });

  it('arms the "taking longer" timer again when a signed run is retried', () => {
    const failed = steps(toSigning().state, [
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'created', executionId: EXEC },
      },
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'phase', phase: 'awaiting-deposit' },
      },
      { type: 'RUN_FAILED', attempt: 1, error: new Error('poll') },
    ]).state;

    expect(failed).toMatchObject({ kind: 'error', run: { delayArmed: false } });

    const { state, effects } = steps(failed, [{ type: 'RETRY' }]);

    expect(state).toMatchObject({
      kind: 'tracking',
      run: { delayArmed: true },
    });
    expect(effects).toContainEqual({ type: 'armDelay', attempt: 1 });
  });

  it('classifies a failed quote, and refreshes back to confirm', () => {
    const failed = steps(initialManageState, [
      { type: 'START', input: INPUT },
      {
        type: 'OPEN_LISTED',
        attempt: 1,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
      { type: 'QUOTE_FAILED', attempt: 1, error: new Error('debt') },
    ]).state;

    expect(failed).toMatchObject({
      kind: 'error',
      error: 'debtChanged',
      step: 0,
    });

    const { state } = steps(failed, [
      { type: 'REFRESH' },
      {
        type: 'OPEN_LISTED',
        attempt: 2,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
      { type: 'QUOTED', attempt: 2, quoted: QUOTED },
    ]);

    expect(state).toMatchObject({ kind: 'confirm', run: { attempt: 2 } });
  });

  it('confirms again on retry after a refresh whose quote failed', () => {
    const failed = steps(toConfirm(), [
      { type: 'CONFIRM' },
      {
        type: 'OPEN_LISTED',
        attempt: 1,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
      { type: 'PRECHECK_FAILED', attempt: 1, error: new Error('debt') },
      { type: 'REFRESH' },
      {
        type: 'OPEN_LISTED',
        attempt: 2,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
      { type: 'QUOTE_FAILED', attempt: 2, error: new Error('gas') },
    ]).state;

    const { state } = steps(failed, [
      { type: 'RETRY' },
      {
        type: 'OPEN_LISTED',
        attempt: 3,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
      { type: 'QUOTED', attempt: 3, quoted: QUOTED },
    ]);

    // Its figures were never shown, so nothing runs yet.
    expect(state).toMatchObject({ kind: 'confirm', run: { attempt: 3 } });
  });

  it('checks the accepted dry run once more before it runs', () => {
    const checked = steps(toConfirm(), [
      { type: 'CONFIRM' },
      {
        type: 'OPEN_LISTED',
        attempt: 1,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
    ]);

    expect(checked.state).toMatchObject({ kind: 'prechecking' });
    expect(checked.effects).toContainEqual({
      type: 'precheck',
      attempt: 1,
      input: INPUT,
      quoted: QUOTED,
    });
    // Confirmed: the dialog never goes back to its Confirm button.
    expect(manageDialogStep(checked.state, view)).toMatchObject({
      kind: 'pending',
      note: 'sign',
    });

    const failed = steps(checked.state, [
      { type: 'PRECHECK_FAILED', attempt: 1, error: new Error('debt') },
    ]).state;

    expect(failed).toMatchObject({ kind: 'error', error: 'debtChanged' });
    expect(manageDialogStep(failed, view)).toMatchObject({
      action: 'refresh',
    });
  });

  it('drops a result for an attempt the user left', () => {
    const left = steps(initialManageState, [
      { type: 'START', input: INPUT },
      { type: 'CLOSE' },
      {
        type: 'OPEN_LISTED',
        attempt: 1,
        owner: WALLET,
        open: undefined,
        known: undefined,
      },
    ]).state;

    expect(left).toEqual({ kind: 'idle', attempt: 2 });
  });

  it('keeps a signed run tracked out of sight when its dialog closes', () => {
    const signed = steps(toSigning().state, [
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'created', executionId: EXEC },
      },
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'phase', phase: 'settling' },
      },
      { type: 'DELAY_ELAPSED', attempt: 1 },
    ]).state;

    expect(manageDialogStep(signed, view)).toMatchObject({
      warning: true,
      closable: true,
    });

    const { state } = steps(signed, [{ type: 'CLOSE' }]);

    expect(state).toMatchObject({ kind: 'tracking', hidden: true });
    expect(manageDialogStep(state, view)).toBeUndefined();

    expect(
      steps(state, [{ type: 'RUN_DONE', attempt: 1, id: EXEC }]).state,
    ).toMatchObject({ kind: 'done' });
  });

  it('follows a request restored after a reload', () => {
    const { state, effects } = steps(initialManageState, [
      {
        type: 'RESTORE',
        execution: { id: EXEC, status: 'DEPOSIT_PROCESSING' },
        known: undefined,
      },
    ]);

    expect(state).toMatchObject({
      kind: 'tracking',
      run: { executionId: EXEC, step: 1, signed: true },
    });
    expect(effects).toEqual([
      { type: 'follow', attempt: 1, executionId: EXEC },
    ]);
    expect(manageDialogStep(state, view)).toMatchObject({
      closable: true,
    });
  });

  it('settles a run that failed on-chain', () => {
    const { state, effects } = steps(toSigning().state, [
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'created', executionId: EXEC },
      },
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'phase', phase: 'settling' },
      },
      {
        type: 'RUNNER',
        attempt: 1,
        event: { type: 'status', status: 'OPERATION_FAILED' },
      },
      {
        type: 'RUN_FAILED',
        attempt: 1,
        error: new GuardError('OPERATION_FAILED' as never, 'failed'),
      },
    ]);

    expect(state).toMatchObject({ kind: 'error', error: 'unknown', step: 1 });
    expect(effects).toContainEqual({
      type: 'progress',
      op: 'forget',
      wallet: WALLET,
      executionId: EXEC,
    });
  });

  it('shows signing from Confirm on, while the wallet is checked', () => {
    const { state } = steps(toConfirm(), [{ type: 'CONFIRM' }]);

    expect(state).toMatchObject({ kind: 'checking', then: 'run' });
    expect(manageDialogStep(state, view)).toMatchObject({
      kind: 'pending',
      note: 'sign',
    });
  });

  /** Signed (attempt 1), then failed with `error`. */
  const failSigned = (error: unknown, kind: Kind) => {
    const e = env({
      runnerSigned: true,
      ops: { ...env().ops, classify: () => kind },
    });

    const failed = steps(
      toSigning().state,
      [
        {
          type: 'RUNNER',
          attempt: 1,
          event: { type: 'created', executionId: EXEC },
        },
        {
          type: 'RUNNER',
          attempt: 1,
          event: { type: 'phase', phase: 'awaiting-deposit' },
        },
        {
          type: 'RUNNER',
          attempt: 1,
          event: { type: 'status', status: 'DEPOSIT_PENDING' },
        },
        { type: 'RUN_FAILED', attempt: 1, error },
      ],
      e,
    ).state;

    return { failed, env: e };
  };

  it('leaves a declined deposit on close, never asking for it again', () => {
    const { failed, env: e } = failSigned(
      new DepositTransferError(EXEC, { cause: REJECTION }),
      'depositRejected',
    );

    const { state, effects } = steps(failed, [{ type: 'CLOSE' }], e);

    expect(failed).toMatchObject({ kind: 'error', error: 'depositRejected' });
    expect(state).toEqual({ kind: 'idle', attempt: 2 });
    expect(effects).toEqual([{ type: 'clearDelay' }]);
  });

  it('leaves a run whose wallet disconnected on close', () => {
    const { failed, env: e } = failSigned(
      new Error('gone'),
      'walletDisconnected',
    );

    expect(steps(failed, [{ type: 'CLOSE' }], e).state).toMatchObject({
      kind: 'idle',
    });
  });

  it('shows the run tracked out of sight again when another is started', () => {
    const { failed, env: e } = failSigned(new Error('poll'), 'unknown');
    const closed = steps(failed, [{ type: 'CLOSE' }], e);

    expect(closed.effects).toEqual([
      { type: 'follow', attempt: 1, executionId: EXEC },
    ]);
    expect(manageDialogStep(closed.state, view)).toBeUndefined();

    const { state, effects } = steps(
      closed.state,
      [{ type: 'START', input: INPUT }],
      e,
    );

    expect(effects).toEqual([]);
    expect(state).toMatchObject({ kind: 'tracking', run: { attempt: 1 } });
    expect(manageDialogStep(state, view)).toMatchObject({
      kind: 'pending',
      closable: true,
    });
  });

  it('waits for a restored deposit without asking for it', () => {
    const restored = (status: Execution['status']) =>
      steps(initialManageState, [
        { type: 'RESTORE', execution: { id: EXEC, status }, known: undefined },
      ]).state;

    expect(manageDialogStep(restored('DEPOSIT_PENDING'), view)).toMatchObject({
      note: 'awaitingDeposit',
    });
    // A withdraw draws no deposit status: it has no deposit leg.
    expect(
      manageDialogStep(restored('CREATED'), {
        ...view,
        statusStep: () => undefined,
      }),
    ).toMatchObject({ note: 'working' });
  });

  it('starts a run with a fresh attempt', () => {
    expect(freshRun(3, WALLET, INPUT)).toMatchObject({
      attempt: 3,
      input: INPUT,
      step: 0,
    });
  });
});
