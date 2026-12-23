import { createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { createAppRouter } from '@/router';
import { emptyBalances } from '@/tests/balancesMock';
import { withBorrow } from '@/tests/withBorrow';
import type { BalancesMockState } from '@/tests/balancesMock';

/*
 * The New loan form keeps what the user entered while they go to My
 * positions and back (`LoanFormInputsProvider` in `BorrowSection`), in
 * memory only: nothing goes to browser storage, and a new app (a reload)
 * starts afresh. The whole app runs over fake markets, disconnected or with
 * a wallet holding balances.
 */

const wallet = vi.hoisted(() => ({
  address: undefined as string | undefined,
  isConnected: false,
  connect: vi.fn(),
  disconnect: vi.fn(),
  family: null as 'evm' | null,
}));

const balances = vi.hoisted(() => ({}) as BalancesMockState);

vi.mock('@/domains/wallet/hooks/useWallet', async () =>
  (await import('@/tests/walletMock')).createWalletMock(wallet),
);

vi.mock('@/domains/wallet/providers/WalletSessionProvider', async () =>
  (await import('@/tests/walletMock')).createWalletProviderMock(),
);

vi.mock('@/domains/positions/hooks/useOwnerAccounts', async () =>
  (await import('@/tests/fakePositions')).createOwnerAccountsMock(),
);

/** A USDT reserve at `variableBorrowApr`, for the mocks below. */
const usdtOf = vi.hoisted(
  () => async (variableBorrowApr: number) =>
    (await import('@/tests/fakeMarkets')).usdc({
      asset: '0x0000000000000000000000000000000000000004',
      symbol: 'USDT',
      assetId: 'nep141:usdt',
      variableBorrowApr,
    }),
);

// The fake Aave markets, taking ETH as well as WETH, with USDT also lent on
// Base: the collateral and the borrow token can both be changed.
vi.mock('@/domains/markets/aaveV3', async () => {
  const {
    createFakeAdapter,
    FAKE_ARB,
    FAKE_BASE,
    FAKE_SNAPSHOTS,
    nativeEth,
    pairSnapshot,
    usdc,
  } = await import('@/tests/fakeMarkets');

  const base = FAKE_SNAPSHOTS[FAKE_BASE.id]!;
  const arb = FAKE_SNAPSHOTS[FAKE_ARB.id]!;
  const snapshots = {
    [FAKE_BASE.id]: pairSnapshot(FAKE_BASE, {
      collateral: [...base.collateral, nativeEth()],
      borrowable: [usdc(), await usdtOf(0.051)],
    }),
    [FAKE_ARB.id]: {
      ...arb,
      collateral: [
        ...arb.collateral,
        nativeEth({ maxLtvBps: 8000, liquidationLtvBps: 8250 }),
      ],
    },
  };

  return {
    createAaveV3Adapter: () =>
      createFakeAdapter({
        id: 'aave-v3',
        getMarketSnapshot: async (market) => {
          const found = snapshots[market.id];

          if (!found) {
            throw new Error(`no snapshot for ${market.id}`);
          }

          return found;
        },
      }),
  };
});

// A second provider, never the best: Spark on Base lends USDC at 6.00% and
// USDT at 6.20%, so picking it is the user's choice.
vi.mock('@/domains/markets/morphoBlue', async () => {
  const { createFakeSparkAdapter, nativeEth, pairSnapshot, usdc, weth } =
    await import('@/tests/fakeMarkets');

  const usdt = await usdtOf(0.062);

  return {
    createMorphoBlueAdapter: () =>
      createFakeSparkAdapter(async (market) =>
        pairSnapshot(market, {
          collateral: [weth(), nativeEth()],
          borrowable: [usdc({ variableBorrowApr: 0.06 }), usdt],
        }),
      ),
  };
});

vi.mock('@aurora-is-near/intents-connect/react', async (importOriginal) =>
  (await import('@/tests/balancesMock')).createBalancesMock(
    importOriginal,
    balances,
  ),
);

const RECIPIENT = '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21';

/** Wallet tokens, priced by 1Click: 1.5 ETH on Base, 0.5 WETH on Ethereum. */
const ETH = {
  assetId: 'nep141:base.omft.near',
  symbol: 'ETH',
  blockchain: 'base',
  decimals: 18,
  price: 3000,
};

const WETH_ETHEREUM = {
  assetId: 'nep141:eth-weth.omft.near',
  symbol: 'WETH',
  blockchain: 'eth',
  decimals: 18,
  price: 3000,
};

const connectHolding = () => {
  const empty = emptyBalances();

  wallet.isConnected = true;
  wallet.family = 'evm';
  wallet.address = '0x2222222222222222222222222222222222222222';
  balances.wallet = {
    ...empty.wallet,
    status: 'success',
    tokens: [ETH, WETH_ETHEREUM],
    balances: {
      [ETH.assetId]: '1500000000000000000',
      [WETH_ETHEREUM.assetId]: '500000000000000000',
    },
  };
  balances.supported = {
    ...empty.supported,
    status: 'success',
    origins: [ETH, WETH_ETHEREUM].map(({ assetId }) => ({ assetId })),
  };
};

const renderApp = async () => {
  const history = createMemoryHistory({
    initialEntries: [withBorrow('/')],
  });

  const view = render(<App router={createAppRouter(history)} />);

  // The markets loaded: a card is selected.
  await screen.findByRole('button', { name: /\bAave /, pressed: true });

  return { history, view };
};

const tab = (name: string) =>
  screen.getByRole('tab', { name: new RegExp(`^${name}`) });

const supplyPicker = () =>
  screen.getByRole('button', { name: /^Select your collateral / });

const borrowPicker = () =>
  screen.getByRole('button', { name: /^Choose what to borrow / });

const amountField = () =>
  screen.getByRole('textbox', { name: 'Collateral amount' });

const slider = () =>
  screen.getByRole('slider', { name: 'Loan to value, percent' });

const anotherWallet = () =>
  screen.getByRole('radio', { name: /^Another wallet/ });

const recipientField = () =>
  screen.getByRole('textbox', { name: 'Recipient wallet address' });

const spark = () => screen.getByRole('button', { name: /\bSpark / });

type User = ReturnType<typeof userEvent.setup>;

const pickCollateral = async (user: User, name: RegExp) => {
  await user.click(supplyPicker());
  await user.click(
    within(
      screen.getByRole('dialog', { name: 'Choose collateral token' }),
    ).getByRole('button', { name }),
  );
};

/**
 * ETH as collateral, USDT to borrow, 1.5 ETH, LTV 52%, Spark rather than
 * the best market, and another wallet to receive it.
 */
const fillForm = async (user: User) => {
  await pickCollateral(user, /^ETH /);
  await user.click(borrowPicker());
  await user.click(
    within(
      screen.getByRole('dialog', { name: 'Choose token to borrow' }),
    ).getByRole('button', { name: /^USDT / }),
  );
  await user.type(amountField(), '1.5');
  slider().focus();
  await user.keyboard('{ArrowRight}{ArrowRight}');
  await user.click(spark());
  await user.click(anotherWallet());
  await user.type(recipientField(), RECIPIENT);
};

const expectFilled = async () => {
  expect(supplyPicker()).toHaveAccessibleName(/^Select your collateral ETH /);
  expect(borrowPicker()).toHaveAccessibleName(
    'Choose what to borrow USDT Base',
  );
  expect(amountField()).toHaveValue('1.5');
  expect(slider()).toHaveValue('52');
  expect(anotherWallet()).toBeChecked();
  expect(recipientField()).toHaveValue(RECIPIENT);

  // The market picked, not the best one (Aave on Base at 5.10%); what the
  // inputs derive, such as the market cards, is worked out again.
  await waitFor(() => expect(spark()).toHaveAttribute('aria-pressed', 'true'));

  expect(screen.getByRole('button', { name: /\bAave 5\.10%/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
};

const toPositionsAndBack = async (
  user: User,
  history: { location: { pathname: string } },
) => {
  await user.click(tab('My positions'));
  await waitFor(() => expect(history.location.pathname).toBe('/positions'));

  expect(
    screen.queryByRole('textbox', { name: 'Collateral amount' }),
  ).not.toBeInTheDocument();

  await user.click(tab('New loan'));
  await waitFor(() => expect(history.location.pathname).toBe('/'));
};

let setItem: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  Object.assign(balances, emptyBalances());
  wallet.isConnected = false;
  wallet.family = null;
  wallet.address = undefined;
  setItem = vi.spyOn(Storage.prototype, 'setItem');
});

afterEach(() => {
  setItem.mockRestore();
});

describe('NewLoanPage: the form’s inputs across the Borrow tabs', () => {
  it('shows the collateral, borrow token, amount, LTV, market and recipient entered after going to My positions and back', async () => {
    const user = userEvent.setup();
    const { history } = await renderApp();

    await fillForm(user);
    await expectFilled();

    await toPositionsAndBack(user, history);

    await expectFilled();
  });

  it('shows the held balance picked, connected, after going to My positions and back', async () => {
    const user = userEvent.setup();

    connectHolding();

    const { history } = await renderApp();

    await pickCollateral(user, /^WETH /);

    expect(supplyPicker()).toHaveAccessibleName(
      'Select your collateral WETH Ethereum',
    );
    expect(screen.getByText('Available 0.5 WETH')).toBeInTheDocument();

    await toPositionsAndBack(user, history);

    expect(supplyPicker()).toHaveAccessibleName(
      'Select your collateral WETH Ethereum',
    );
    expect(screen.getByText('Available 0.5 WETH')).toBeInTheDocument();
  });

  it('writes nothing to browser storage or cookies, and a reload starts the form afresh', async () => {
    const user = userEvent.setup();
    const { history, view } = await renderApp();

    await fillForm(user);
    await toPositionsAndBack(user, history);
    await expectFilled();

    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage).toHaveLength(0);
    expect(window.sessionStorage).toHaveLength(0);
    expect(document.cookie).toBe('');

    // A reload: the app starts again, with nothing kept.
    view.unmount();
    await renderApp();

    expect(supplyPicker()).toHaveAccessibleName(
      /^Select your collateral WETH /,
    );
    expect(borrowPicker()).toHaveAccessibleName(
      'Choose what to borrow USDC Arbitrum',
    );
    expect(amountField()).toHaveValue('');
    expect(slider()).toHaveValue('50');
    expect(anotherWallet()).not.toBeChecked();
    expect(spark()).toHaveAttribute('aria-pressed', 'false');
  });
});
