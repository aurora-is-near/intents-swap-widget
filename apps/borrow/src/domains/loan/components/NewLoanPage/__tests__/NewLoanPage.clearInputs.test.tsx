import { IntentsConnectApiError } from '@aurora-is-near/intents-connect';
import { createMemoryHistory } from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Execution,
  ListExecutionsQuery,
  RunnerEvent,
} from '@aurora-is-near/intents-connect';
import type {
  UseExecutionOptions,
  UseExecutionResult,
  UseWalletExecutionsResult,
} from '@aurora-is-near/intents-connect/react';

import { App } from '@/App';
import { createAppRouter } from '@/router';
import { dryExecution, dryPreview } from '@/tests/executionFixtures';
import { FAKE_BASE, usdc, weth } from '@/tests/fakeMarkets';
import { BORROW_DELAYED_AFTER_MS } from '@/domains/borrow/utils/classifyBorrowError';
import { AAVE_BORROW_INTENT } from '@/domains/borrow/utils/recipe';
import { deferred } from '@/tests/helpers';
import { withBorrow } from '@/tests/withBorrow';

import type { BorrowRequest } from '../../../hooks/useLoanForm';

/*
 * What the New loan form keeps after a borrow: a loan opened clears its
 * amount and LTV for the next one and keeps its tokens and recipient; a
 * refused or cancelled borrow, the previous borrow followed instead, or
 * inputs changed for the next loan leave every input as it was. A loan that
 * opens while the user is on My positions clears them on return. The form
 * is a stand-in that shows and sets the inputs `LoanFormInputsProvider`
 * holds.
 */

const wallet = vi.hoisted(() => ({
  address: '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21' as string | undefined,
  isConnected: true,
  connect: vi.fn(),
  disconnect: vi.fn(),
  family: 'evm' as const,
}));

const sdk = vi.hoisted(() => ({
  result: null as UseExecutionResult | null,
  onEvent: undefined as ((event: RunnerEvent) => void) | undefined,
  /** The wallet's open executions, before a borrow runs. */
  open: [] as Execution[],
  /** What reading one execution by its id finds. */
  byId: [] as Execution[],
  listExecutions: undefined as
    | ((owner: string, query?: ListExecutionsQuery) => Promise<Execution[]>)
    | undefined,
}));

vi.mock('@/domains/wallet/hooks/useWallet', async () =>
  (await import('@/tests/walletMock')).createWalletMock(wallet),
);

vi.mock('@/domains/wallet/providers/WalletSessionProvider', async () =>
  (await import('@/tests/walletMock')).createWalletProviderMock(),
);

vi.mock('@/domains/positions/hooks/useOwnerAccounts', async () =>
  (await import('@/tests/fakePositions')).createOwnerAccountsMock(),
);

vi.mock('@/domains/positions/hooks/useRefreshPositions', () => ({
  useRefreshPositionsOnDone: vi.fn(),
}));

vi.mock('@/domains/markets/aaveV3', async () =>
  (await import('@/tests/aaveV3Mock')).createAaveV3Mock(),
);
vi.mock('@/domains/markets/morphoBlue', async () =>
  (await import('@/tests/aaveV3Mock')).createMorphoBlueMock(),
);

vi.mock('@aurora-is-near/intents-connect/react', async (importOriginal) => ({
  ...(await importOriginal()),
  useIntentsConnect: () => ({
    api: { listExecutions: sdk.listExecutions },
    wallet: null,
  }),
  // Nothing restored on mount: no borrow is on its way.
  useWalletExecutions: (): UseWalletExecutionsResult => ({
    executions: [],
    status: 'success',
    refresh: async () => [],
  }),
  useExecution: (options: UseExecutionOptions = {}) => {
    sdk.onEvent = options.onEvent;

    if (!sdk.result) {
      throw new Error('no fake execution');
    }

    return sdk.result;
  },
}));

const RECIPIENT = '0x1111111111111111111111111111111111111111';

/** 3,000 USDC on Arbitrum, as WETH on Aave Base, at LTV 50%. */
const REQUEST: BorrowRequest = {
  market: { ...FAKE_BASE, provider: 'aave-v3' },
  collateral: weth(),
  borrow: usdc(),
  origin: { assetId: 'nep141:arb-usdc', chain: 'arb', decimals: 6 },
  amount: 3_000_000_000n,
  ltv: 50,
  estimatedBorrowAmount: 1_500_000_000n,
  recipient: undefined,
  fundingRows: undefined,
  paid: {
    assetId: 'nep141:arb-usdc',
    symbol: 'USDC',
    chain: 'arb',
    decimals: 6,
    amount: 5_000_000_000n,
  },
};

vi.mock('../../NewLoanForm/NewLoanForm', async () => {
  const { useLoanFormInputs } = await import(
    '../../../providers/LoanFormInputsProvider'
  );

  return {
    NewLoanForm: ({
      onBorrow,
    }: {
      onBorrow?: (request: BorrowRequest) => void;
    }) => {
      const store = useLoanFormInputs();

      return (
        <>
          <output aria-label="Form inputs">
            {JSON.stringify(store.inputs)}
          </output>
          <button
            type="button"
            onClick={() => {
              store.setFundingId('nep141:arb-usdc');
              store.setCollateralPick('WETH');
              store.setAmount('3000');
              store.setBorrowSymbol('USDT');
              store.setLtv(65);
              store.setPickedProvider('aave-v3');
              store.setRecipientTicked(true);
              store.setRecipient(RECIPIENT);
            }}>
            Fill the form
          </button>
          <button type="button" onClick={() => store.setAmount('2')}>
            Type another amount
          </button>
          <button type="button" onClick={() => onBorrow?.(REQUEST)}>
            Borrow 1,485 USDC on Aave
          </button>
        </>
      );
    },
  };
});

const FILLED = {
  fundingId: 'nep141:arb-usdc',
  collateralPick: 'WETH',
  amount: '3000',
  borrowSymbol: 'USDT',
  ltv: 65,
  pickedProvider: 'aave-v3',
  recipientTicked: true,
  recipient: RECIPIENT,
};

const fakeExecution = (run: Promise<Execution>): UseExecutionResult => ({
  phase: 'idle',
  hasSubmittedSignature: false,
  isCancelling: false,
  isBusy: false,
  preview: vi.fn().mockImplementation(async (plan) => dryPreview(plan)),
  run: vi.fn(() => run),
  previewSteps: vi.fn(),
  runSteps: vi.fn(),
  runOut: vi.fn(),
  resume: vi.fn(),
  retryDeposit: vi.fn(),
  cancel: vi.fn(async () => {}),
});

const EXECUTION_ID = 'exec-1';

const emit = (...events: RunnerEvent[]) =>
  act(() => {
    events.forEach((event) => sdk.onEvent?.(event));
  });

let run = deferred<Execution>();
let resume = deferred<Execution>();

beforeEach(() => {
  run = deferred<Execution>();
  resume = deferred<Execution>();
  sdk.result = {
    ...fakeExecution(run.promise),
    resume: vi.fn(() => resume.promise),
  };
  sdk.open = [];
  sdk.byId = [];
  sdk.listExecutions = vi.fn(
    async (_wallet: string, query?: ListExecutionsQuery) =>
      query?.id === undefined
        ? sdk.open
        : sdk.byId.filter(({ id }) => id === query.id),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

/** What the form holds; read behind a dialog too, which hides the page. */
const inputs = () =>
  JSON.parse(
    screen.getByRole('status', { name: 'Form inputs', hidden: true })
      .textContent ?? '',
  ) as unknown;

/** The app at New loan, the form filled and its borrow confirmed. */
const borrow = async (user: ReturnType<typeof userEvent.setup>) => {
  const history = createMemoryHistory({ initialEntries: [withBorrow('/')] });

  render(<App router={createAppRouter(history)} />);

  await user.click(
    await screen.findByRole('button', { name: 'Fill the form' }),
  );

  expect(inputs()).toEqual(FILLED);

  await user.click(
    screen.getByRole('button', { name: 'Borrow 1,485 USDC on Aave' }),
  );

  return history;
};

/** Confirms the loan: it is created as `EXECUTION_ID` and goes on its way. */
const confirm = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(
    await screen.findByRole('button', { name: 'Confirm in wallet' }),
  );

  emit(
    { type: 'phase', phase: 'awaiting-signature' },
    { type: 'created', executionId: EXECUTION_ID },
  );
};

/**
 * The borrow takes longer than usual and the user closes its dialog,
 * keeping it tracked: the form is in reach again.
 */
const keepTracking = async (user: ReturnType<typeof userEvent.setup>) => {
  emit(
    { type: 'phase', phase: 'submitting' },
    { type: 'deposit-sent', txHash: '0xtx' },
  );

  act(() => {
    vi.advanceTimersByTime(BORROW_DELAYED_AFTER_MS);
  });

  await user.click(
    await screen.findByRole('button', { name: 'Close and keep tracking' }),
  );
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
};

/** Delayed borrows wait on timers: these tests run on fake ones. */
const delayedUser = () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });

  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
};

const CLEARED = { ...FILLED, amount: '', ltv: 50 };

describe('NewLoanPage: the form’s inputs after a borrow', () => {
  it('clears the amount and LTV after the loan opens, keeping the tokens, market and recipient, also after My positions and back', async () => {
    const user = userEvent.setup();
    const history = await borrow(user);

    await confirm(user);

    // Still on its way: nothing is cleared.
    expect(inputs()).toEqual(FILLED);

    await act(async () => {
      run.resolve({ ...dryExecution(), id: EXECUTION_ID, status: 'SUCCESS' });
    });

    await screen.findByRole('dialog', { name: 'Loan opened' });

    expect(inputs()).toEqual(CLEARED);

    await user.click(screen.getByRole('button', { name: 'View position' }));
    await waitFor(() => expect(history.location.pathname).toBe('/positions'));
    await user.click(screen.getByRole('tab', { name: /^New loan/ }));
    await waitFor(() => expect(history.location.pathname).toBe('/'));

    expect(inputs()).toEqual(CLEARED);
  });

  it('leaves every input when the borrow is refused', async () => {
    const user = userEvent.setup();

    await borrow(user);
    await confirm(user);

    await act(async () => {
      run.reject(
        new IntentsConnectApiError('Intents Connect API error', 400, {
          error: 'No liquidity available',
        }),
      );
    });

    expect(await screen.findByText('No liquidity available')).toBeVisible();
    expect(inputs()).toEqual(FILLED);
  });

  it('leaves every input when the borrow is cancelled', async () => {
    const user = userEvent.setup();

    await borrow(user);
    await screen.findByRole('dialog', { name: 'Confirm loan' });
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );

    expect(inputs()).toEqual(FILLED);
  });

  it('leaves every input when Borrow follows the previous borrow instead, and it opens', async () => {
    const user = userEvent.setup();
    const previous: Execution = {
      ...dryExecution(),
      id: 'exec-previous',
      status: 'DEPOSIT_PROCESSING',
      metadata: { intent: AAVE_BORROW_INTENT },
    };

    sdk.open = [previous];
    await borrow(user);

    expect(
      await screen.findByText('Your previous borrow is still in progress'),
    ).toBeVisible();
    expect(sdk.result?.resume).toHaveBeenCalledExactlyOnceWith('exec-previous');

    await act(async () => {
      resume.resolve({ ...previous, status: 'SUCCESS' });
    });

    await screen.findByRole('dialog', { name: 'Loan opened' });

    // The loan these inputs asked for was never made.
    expect(inputs()).toEqual(FILLED);
  });

  it('keeps an amount typed for the next loan while the borrow was tracked, when it opens', async () => {
    const user = delayedUser();

    await borrow(user);
    await confirm(user);
    await keepTracking(user);

    await user.click(
      screen.getByRole('button', { name: 'Type another amount' }),
    );

    await act(async () => {
      run.resolve({ ...dryExecution(), id: EXECUTION_ID, status: 'SUCCESS' });
    });

    await screen.findByRole('dialog', { name: 'Loan opened' });

    expect(inputs()).toEqual({ ...FILLED, amount: '2' });
  });

  describe('a tracked borrow settling while the user is on My positions', () => {
    /** Borrows, keeps it tracked and goes to My positions, where it settles. */
    const settleAway = async (status: Execution['status']) => {
      const user = delayedUser();
      const history = await borrow(user);

      await confirm(user);
      await keepTracking(user);

      await user.click(screen.getByRole('tab', { name: /^My positions/ }));
      await waitFor(() => expect(history.location.pathname).toBe('/positions'));

      sdk.byId = [{ ...dryExecution(), id: EXECUTION_ID, status }];

      await user.click(screen.getByRole('tab', { name: /^New loan/ }));
      await waitFor(() => expect(history.location.pathname).toBe('/'));
      await waitFor(() =>
        expect(sdk.listExecutions).toHaveBeenCalledWith(wallet.address, {
          id: EXECUTION_ID,
        }),
      );
    };

    it('clears the amount and LTV on return when it opened', async () => {
      await settleAway('SUCCESS');

      await waitFor(() => expect(inputs()).toEqual(CLEARED));
    });

    it('leaves every input on return when it failed', async () => {
      await settleAway('OPERATION_FAILED');

      await act(async () => {});

      expect(inputs()).toEqual(FILLED);
    });
  });
});
