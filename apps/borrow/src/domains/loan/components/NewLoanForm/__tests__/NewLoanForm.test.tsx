import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IntentsApiError } from '@aurora-is-near/intents-connect';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketAdaptersProvider } from '@/domains/markets/providers/MarketAdaptersProvider';
import { emptyBalances } from '@/tests/balancesMock';
import {
  createFakeAdapter,
  createFakeSparkAdapter,
  createTestQueryClient,
  FAKE_ARB,
  FAKE_BASE,
  FAKE_SNAPSHOTS,
  pairSnapshot,
  USD,
  usdc,
  weth,
} from '@/tests/fakeMarkets';
import type { BalancesMockState } from '@/tests/balancesMock';
import type {
  CollateralReserve,
  LendingMarketAdapter,
  MarketSnapshot,
} from '@/domains/markets/types';

import { ROUTE_AMOUNT_DEBOUNCE_MS } from '../../../hooks/useRouteChecks';
import { quoteRoute } from '../../../utils/quoteRoute';
import { NewLoanForm } from '../NewLoanForm';
import type { BorrowRequest } from '../../../hooks/useLoanForm';

const wallet = vi.hoisted(() => ({
  address: undefined as string | undefined,
  isConnected: false,
  connect: vi.fn(),
  disconnect: vi.fn(),
}));

const balances = vi.hoisted(() => ({}) as BalancesMockState);

vi.mock('@/domains/wallet/hooks/useWallet', async () =>
  (await import('@/tests/walletMock')).createWalletMock(wallet),
);

vi.mock('@aurora-is-near/intents-connect/react', async (importOriginal) =>
  (await import('@/tests/balancesMock')).createBalancesMock(
    importOriginal,
    balances,
  ),
);

/** Wallet tokens, priced by 1Click. */
const ETH = {
  assetId: 'nep141:base.omft.near',
  symbol: 'ETH',
  blockchain: 'base',
  decimals: 18,
  price: 3000,
};

/** WETH held on Ethereum: supplied as WETH, bridged to the market's chain. */
const WETH_ETHEREUM = {
  assetId: 'nep141:eth-weth.omft.near',
  symbol: 'WETH',
  blockchain: 'eth',
  decimals: 18,
  price: 3000,
};

const WBTC = {
  assetId: 'nep141:eth-wbtc.omft.near',
  symbol: 'WBTC',
  blockchain: 'eth',
  decimals: 8,
  price: 90_000,
};

const USDT = {
  assetId: 'nep141:arb-usdt.omft.near',
  symbol: 'USDT',
  blockchain: 'arb',
  decimals: 6,
  price: 1,
};

const MEME = {
  assetId: 'nep141:base-meme.omft.near',
  symbol: 'MEME',
  blockchain: 'base',
  decimals: 18,
  price: 0.5,
};

/**
 * 1.5 ETH ($4,500), 0.04 WBTC ($3,600), 2,500 USDT, 0.5 WETH on Ethereum
 * ($1,500), 1 MEME (unsupported). The fake markets take only WETH as
 * collateral, so only ETH and WETH can be supplied.
 */
const holdBalances = () => {
  const empty = emptyBalances();

  balances.wallet = {
    ...empty.wallet,
    status: 'success',
    tokens: [ETH, WBTC, USDT, WETH_ETHEREUM, MEME],
    balances: {
      [ETH.assetId]: '1500000000000000000',
      [WETH_ETHEREUM.assetId]: '500000000000000000',
      [WBTC.assetId]: '4000000',
      [USDT.assetId]: '2500000000',
      [MEME.assetId]: '1000000000000000000',
    },
  };
  balances.supported = {
    ...empty.supported,
    status: 'success',
    origins: [ETH, WBTC, USDT, WETH_ETHEREUM].map(({ assetId }) => ({
      assetId,
    })),
  };
};

const setConnected = (connected: boolean) => {
  wallet.isConnected = connected;
  wallet.address = connected
    ? '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21'
    : undefined;
};

/** The fake markets, with USDT also borrowable on Base. */
const SNAPSHOTS: Readonly<Record<string, MarketSnapshot>> = {
  ...FAKE_SNAPSHOTS,
  [FAKE_BASE.id]: pairSnapshot(FAKE_BASE, {
    collateral: [weth()],
    borrowable: [
      usdc(),
      usdc({
        asset: '0x0000000000000000000000000000000000000003',
        symbol: 'USDT',
        assetId: 'nep141:usdt',
        variableBorrowApr: 0.051,
      }),
    ],
  }),
};

/**
 * `SNAPSHOTS`, each WETH reserve delivered natively as its own chain's gas
 * token, as Aave's are: each market's route then has its own destination.
 */
const NATIVE_SNAPSHOTS: Readonly<Record<string, MarketSnapshot>> =
  Object.fromEntries(
    Object.entries(SNAPSHOTS).map(([id, snapshot]) => [
      id,
      {
        ...snapshot,
        collateral: snapshot.collateral.map((reserve) => ({
          ...reserve,
          assetId: `nep141:${snapshot.market.chain}.omft.near`,
          nativeDelivery: true,
        })),
      },
    ]),
  );

/**
 * `SNAPSHOTS` with `reserves` added to the collateral of the markets in
 * `marketIds`.
 */
const withCollateral = (
  marketIds: readonly string[],
  ...reserves: CollateralReserve[]
): Record<string, MarketSnapshot> =>
  Object.fromEntries(
    Object.entries(SNAPSHOTS).map(([id, snapshot]) => [
      id,
      marketIds.includes(id)
        ? { ...snapshot, collateral: [...snapshot.collateral, ...reserves] }
        : snapshot,
    ]),
  );

/** Adds `token` to the wallet, `amount` held, and among 1Click's origins. */
const holdToken = (
  token: BalancesMockState['wallet']['tokens'][number],
  amount: string,
) => {
  balances.wallet = {
    ...balances.wallet,
    tokens: [...balances.wallet.tokens, token],
    balances: { ...balances.wallet.balances, [token.assetId]: amount },
  };
  balances.supported = {
    ...balances.supported,
    origins: [...balances.supported.origins, { assetId: token.assetId }],
  };
};

/** ARB: collateral, where added, at $1. */
const ARB_TOKEN = weth({
  asset: '0x0000000000000000000000000000000000000006',
  symbol: 'ARB',
  assetId: 'nep141:arb',
  priceBase: USD,
});

/**
 * Renders the form over `snapshots`, and any `more` providers, and waits for
 * the market list to select `selected` (Aave on Arbitrum, its chosen chain,
 * by default). The cards name no chain: a card is told by its APR. With
 * `selected: null` it waits for nothing (no market will be chosen).
 */
const renderForm = async ({
  snapshots = SNAPSHOTS,
  more = [],
  selected = /\bAave 4\.41%/,
  onBorrow,
  onSwap,
}: {
  snapshots?: Readonly<Record<string, MarketSnapshot>>;
  more?: LendingMarketAdapter[];
  selected?: RegExp | null;
  onBorrow?: (request: BorrowRequest) => void;
  onSwap?: () => void;
} = {}) => {
  const adapter = createFakeAdapter({
    getMarketSnapshot: async (market) => {
      const found = snapshots[market.id];

      if (!found) {
        throw new Error(`no snapshot for ${market.id}`);
      }

      return found;
    },
  });

  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MarketAdaptersProvider adapters={[adapter, ...more]}>
        <NewLoanForm onBorrow={onBorrow} onSwap={onSwap} />
      </MarketAdaptersProvider>
    </QueryClientProvider>,
  );

  if (selected === null) {
    return;
  }

  // The markets loaded: the selected card is pressed.
  await screen.findByRole('button', { name: selected, pressed: true });

  // Connected, the route checks answer (stubbed in `src/tests/setup.ts`)
  // before a market is chosen.
  await waitFor(() => {
    expect(screen.queryByText('Checking routes…')).not.toBeInTheDocument();
  });

  await screen.findByRole('button', { name: selected, pressed: true });
};

const supplyPicker = () =>
  screen.getByRole('button', { name: /^Select your collateral / });

const borrowPicker = () =>
  screen.getByRole('button', { name: /^Choose what to borrow / });

const openSupply = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(supplyPicker());

  return within(
    screen.getByRole('dialog', { name: 'Choose collateral token' }),
  );
};

const amountField = () =>
  screen.getByRole('textbox', { name: 'Collateral amount' });

const received = () =>
  screen.getByRole('status', { name: 'You receive · after fee' });

const feeRow = () => screen.getByText(/^Borrow fee/).parentElement;

beforeEach(() => {
  Object.assign(balances, emptyBalances());
  setConnected(false);
});

describe('NewLoanForm', () => {
  describe('route checks', () => {
    const NO_LIQUIDITY = new IntentsApiError('No liquidity available', 400, {
      message: 'No liquidity available',
    });

    /** No 1Click route into the collateral on `chains`. */
    const closeRoutes = (...chains: string[]) =>
      vi.mocked(quoteRoute).mockImplementation(async (request) => {
        if (
          chains.some(
            (chain) => request.destinationAsset === `nep141:${chain}.omft.near`,
          )
        ) {
          throw NO_LIQUIDITY;
        }

        return {} as never;
      });

    const chosenRoute = () =>
      screen.getByRole('region', { name: 'Chosen route' });

    beforeEach(() => {
      setConnected(true);
      holdBalances();
    });

    it('lends where the collateral can arrive: the lowest rate among the reachable markets', async () => {
      // Arbitrum lends USDC cheaper (4.41%), but ETH has no route there.
      closeRoutes('arb');

      await renderForm({
        snapshots: NATIVE_SNAPSHOTS,
        selected: /\bAave 4\.85%/,
      });

      expect(chosenRoute()).toHaveTextContent(
        'ETH→toUSDCBest deal4.85% APRPool on Base network',
      );
      // Tabular figures pad the decimal point with spaces on both sides.
      expect(within(chosenRoute()).getByText('4.85% APR')).not.toHaveClass(
        'tabular-nums',
      );
      expect(borrowPicker()).toHaveAccessibleName(
        'Choose what to borrow USDC Base',
      );
      expect(
        screen.queryByRole('button', { name: /\bAave 4\.41%/ }),
      ).not.toBeInTheDocument();
    });

    it('compares the checked pools when expanded, collapsed at first', async () => {
      const user = userEvent.setup();

      closeRoutes('arb');

      await renderForm({
        snapshots: NATIVE_SNAPSHOTS,
        selected: /\bAave 4\.85%/,
      });

      const toggle = within(chosenRoute()).getByRole('button');

      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByRole('list', { name: 'Compared pools' }),
      ).not.toBeInTheDocument();
      // The list it controls is in the page, hidden.
      expect(
        document.getElementById(toggle.getAttribute('aria-controls') ?? ''),
      ).not.toBeVisible();

      await user.click(toggle);

      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(
        within(screen.getByRole('list', { name: 'Compared pools' }))
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual(['Aave · Base4.85%Best deal', 'Aave · Arbitrum4.41%No route']);

      const pools = within(
        screen.getByRole('list', { name: 'Compared pools' }),
      );

      expect(pools.getByText('4.85%')).not.toHaveClass('tabular-nums');
      expect(pools.getByText('4.41%')).not.toHaveClass('tabular-nums');

      await user.click(toggle);

      expect(
        screen.queryByRole('list', { name: 'Compared pools' }),
      ).not.toBeInTheDocument();
    });

    it('takes the best of every reachable market', async () => {
      await renderForm({ snapshots: NATIVE_SNAPSHOTS });

      expect(chosenRoute()).toHaveTextContent(
        'ETH→toUSDCBest deal4.41% APRPool on Arbitrum network',
      );
      expect(vi.mocked(quoteRoute)).toHaveBeenCalledWith(
        expect.objectContaining({
          originAsset: ETH.assetId,
          destinationAsset: 'nep141:arb.omft.near',
          dry: true,
        }),
      );
    });

    it('drops a borrow asset lent only where the collateral cannot arrive', async () => {
      const user = userEvent.setup();

      // USDT is lent on Base only.
      closeRoutes('base');

      await renderForm({ snapshots: NATIVE_SNAPSHOTS });

      await user.click(borrowPicker());

      const borrowList = within(
        screen.getByRole('dialog', { name: 'Choose token to borrow' }),
      );

      expect(
        borrowList.getByRole('button', { name: 'USDC $1.00' }),
      ).toBeInTheDocument();
      expect(
        borrowList.queryByRole('button', { name: /^USDT / }),
      ).not.toBeInTheDocument();
    });

    it('names no chain and chooses nothing while the routes are checked', async () => {
      vi.mocked(quoteRoute).mockImplementation(
        () => new Promise<never>(() => {}),
      );

      await renderForm({ snapshots: NATIVE_SNAPSHOTS, selected: null });

      expect(await screen.findByText('Checking routes…')).toBeInTheDocument();
      expect(borrowPicker()).toHaveAccessibleName('Choose what to borrow USDC');
      // The held balance's own chain stays on the Supply trigger.
      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral ETH Base',
      );
      expect(
        screen.queryByRole('region', { name: 'Chosen route' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^Aave /, pressed: true }),
      ).not.toBeInTheDocument();

      await userEvent.setup().type(amountField(), '1');

      expect(
        screen.getByRole('button', { name: 'Finding the best market…' }),
      ).toBeDisabled();
    });

    it('says so, and borrows nothing, when no market can be reached', async () => {
      closeRoutes('base', 'arb');

      await renderForm({ snapshots: NATIVE_SNAPSHOTS, selected: null });

      expect(
        await screen.findByRole('button', { name: 'No route right now' }),
      ).toBeDisabled();
      expect(
        screen.getByText(/1Click can’t bring ETH on Base to a lending market/),
      ).toBeInTheDocument();
    });
  });

  describe('not connected', () => {
    it('lays the form out as three numbered steps, the markets in step 3', async () => {
      await renderForm();

      const step = (name: string) => screen.getByRole('region', { name });

      expect(
        screen
          .getAllByRole('heading', { level: 2 })
          .map((heading) => heading.textContent),
      ).toEqual([
        'Select your collateral',
        'Choose what to borrow',
        'Select the best protocol',
      ]);
      expect(
        within(step('Select your collateral')).getByRole('button', {
          name: /^Select your collateral /,
        }),
      ).toBeInTheDocument();
      expect(
        within(step('Choose what to borrow')).getByRole('slider'),
      ).toBeInTheDocument();
      expect(
        within(step('Select the best protocol')).getByRole('button', {
          name: /\bAave 4\.41%/,
        }),
      ).toBeInTheDocument();
    });

    it('shows the default pair, WETH / USDC, and no balances', async () => {
      const user = userEvent.setup();

      await renderForm();

      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral WETH Arbitrum',
      );
      expect(borrowPicker()).toHaveAccessibleName(
        'Choose what to borrow USDC Arbitrum',
      );
      expect(screen.queryByText(/^Available /)).not.toBeInTheDocument();

      const list = await openSupply(user);
      const wethRow = list.getByRole('button', { name: /^WETH/ });

      // The reserve's price, not a balance.
      expect(wethRow).toHaveAccessibleName('WETH Base · Arbitrum $3,000');
    });

    it('offers only what a market taking the collateral lends', async () => {
      const user = userEvent.setup();

      // ARB is collateral on Arbitrum only, where USDT is not lent.
      await renderForm({ snapshots: withCollateral([FAKE_ARB.id], ARB_TOKEN) });

      const list = await openSupply(user);

      await user.click(list.getByRole('button', { name: /^ARB / }));
      await user.click(borrowPicker());

      const borrowList = within(
        screen.getByRole('dialog', { name: 'Choose token to borrow' }),
      );

      expect(
        borrowList.getByRole('button', { name: 'USDC $1.00' }),
      ).toBeInTheDocument();
      expect(
        borrowList.queryByRole('button', { name: /^USDT / }),
      ).not.toBeInTheDocument();
    });

    it('moves the borrow to USDC when the collateral cannot borrow it', async () => {
      const user = userEvent.setup();

      await renderForm({ snapshots: withCollateral([FAKE_ARB.id], ARB_TOKEN) });

      await user.click(borrowPicker());
      await user.click(
        within(
          screen.getByRole('dialog', { name: 'Choose token to borrow' }),
        ).getByRole('button', { name: /^USDT / }),
      );

      expect(borrowPicker()).toHaveAccessibleName(
        'Choose what to borrow USDT Base',
      );

      const list = await openSupply(user);

      await user.click(list.getByRole('button', { name: /^ARB / }));

      // USDT is lent on Base only: the loan moves to USDC on Arbitrum, and
      // both pickers name its chain.
      expect(borrowPicker()).toHaveAccessibleName(
        'Choose what to borrow USDC Arbitrum',
      );
      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral ARB Arbitrum',
      );
    });

    it('shows the chosen market as the route, from the collateral alone', async () => {
      await renderForm();

      expect(
        screen.getByRole('region', { name: 'Chosen route' }),
      ).toHaveTextContent(
        'WETH→toUSDCBest deal4.41% APRPool on Arbitrum network',
      );
      expect(vi.mocked(quoteRoute)).not.toHaveBeenCalled();
    });

    it('works out the loan from an amount, with oracle prices', async () => {
      const user = userEvent.setup();

      await renderForm();

      expect(screen.getByText('≈ $0.00')).toBeInTheDocument();
      expect(received()).toHaveTextContent('0');
      expect(feeRow()).toHaveTextContent('Borrow fee · 0.30%−0.00 WETH');

      await user.type(amountField(), '2');

      // 2 WETH at $3,000: the fee, 0.30%, is taken from the collateral, as
      // the dry run reports it, so 1.994 WETH at LTV 50% is 2,991 USDC,
      // received whole.
      expect(screen.getByText('≈ $6,000')).toBeInTheDocument();
      expect(received()).toHaveTextContent('2,991');
      expect(feeRow()).toHaveTextContent('Borrow fee · 0.30%−0.006 WETH');
    });
  });

  describe('with WETH delivered as native ETH', () => {
    it('still lists the collateral once, as WETH', async () => {
      const user = userEvent.setup();

      await renderForm({ snapshots: NATIVE_SNAPSHOTS });

      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral WETH Arbitrum',
      );

      const list = await openSupply(user);

      expect(
        list.getByRole('button', { name: 'WETH Base · Arbitrum $3,000' }),
      ).toBeInTheDocument();
      expect(
        list.queryByRole('button', { name: /^ETH / }),
      ).not.toBeInTheDocument();
    });

    it('offers held ETH and WETH, and nothing else', async () => {
      setConnected(true);
      holdBalances();

      const user = userEvent.setup();

      await renderForm({ snapshots: NATIVE_SNAPSHOTS });

      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral ETH Base',
      );

      const list = await openSupply(user);

      expect(
        list.getAllByRole('button', { name: /^(ETH|WETH) / }),
      ).toHaveLength(2);
      expect(
        list.queryByRole('button', { name: /^USDT / }),
      ).not.toBeInTheDocument();
    });
  });

  describe('connected', () => {
    beforeEach(() => {
      setConnected(true);
      holdBalances();
    });

    it('lists only the balances a market takes as collateral, with their USD value', async () => {
      const user = userEvent.setup();

      await renderForm();

      // The most valuable balance that can fund a loan, and what is held.
      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral ETH Base',
      );
      expect(screen.getByText('Available 1.5 ETH')).toBeInTheDocument();
      expect(screen.getByText('Available 1.5 ETH')).not.toHaveClass(
        'tabular-nums',
      );

      const list = await openSupply(user);

      expect(
        list.getByRole('button', { name: 'ETH Base 1.5 $4,500.00' }),
      ).toBeEnabled();
      expect(
        list.getByRole('button', { name: 'WETH Ethereum 0.5 $1,500.00' }),
      ).toBeEnabled();

      // No market takes WBTC, USDT or MEME as collateral: never converted,
      // never listed.
      ['WBTC', 'USDT', 'MEME'].forEach((symbol) => {
        expect(
          list.queryByRole('button', { name: new RegExp(`^${symbol} `) }),
        ).not.toBeInTheDocument();
      });
    });

    it('marks a balance "Coming soon" when the borrow action covers its reserve on no chain', async () => {
      const user = userEvent.setup();
      const wbtcSoon = weth({
        asset: '0x0000000000000000000000000000000000000004',
        symbol: 'WBTC',
        decimals: 8,
        assetId: 'nep141:wbtc',
        priceBase: 90_000n * USD,
        unavailable: true,
        unavailableReason: 'coming-soon',
      });

      await renderForm({ snapshots: withCollateral([FAKE_BASE.id], wbtcSoon) });

      const list = await openSupply(user);

      expect(
        list.getByRole('button', { name: /^WBTC Coming soon · Ethereum/ }),
      ).toBeDisabled();
    });

    it('supplies held BTC as cbBTC', async () => {
      const user = userEvent.setup();
      const BTC = {
        assetId: 'nep141:btc.omft.near',
        symbol: 'BTC',
        blockchain: 'btc',
        decimals: 8,
        price: 90_000,
      };

      // cbBTC is collateral on Base only.
      const cbbtc = weth({
        asset: '0x0000000000000000000000000000000000000005',
        symbol: 'cbBTC',
        decimals: 8,
        assetId: 'nep141:cbbtc',
        maxLtvBps: 7300,
        liquidationLtvBps: 7800,
        priceBase: 90_000n * USD,
      });

      holdToken(BTC, '10000000');

      // The BTC, worth most, funds the loan: cbBTC on Base, at 4.85%.
      await renderForm({
        snapshots: withCollateral([FAKE_BASE.id], cbbtc),
        selected: /\bAave 4\.85%/,
      });

      const list = await openSupply(user);

      await user.click(
        list.getByRole('button', { name: 'BTC Bitcoin 0.1 $9,000.00' }),
      );

      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral BTC Bitcoin',
      );
      // The collateral is cbBTC: the fee is taken in it.
      expect(feeRow()).toHaveTextContent('cbBTC');
    });

    it('lists a suppliable balance 1Click cannot send from, disabled', async () => {
      const user = userEvent.setup();

      // WETH on Ethereum is collateral, but no longer an origin.
      balances.supported = {
        ...balances.supported,
        origins: balances.supported.origins.filter(
          ({ assetId }) => assetId !== WETH_ETHEREUM.assetId,
        ),
      };

      await renderForm();

      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral ETH Base',
      );

      const list = await openSupply(user);

      expect(
        list.getByRole('button', {
          name: /^WETH Not supported yet · Ethereum/,
        }),
      ).toBeDisabled();
    });

    it('shows no empty state when the balances could not be read', async () => {
      const user = userEvent.setup();

      // Only unsuppliable tokens read; Base, where ETH may be, failed.
      balances.wallet = {
        ...balances.wallet,
        tokens: [USDT, MEME],
        balances: {
          [USDT.assetId]: '2500000000',
          [MEME.assetId]: '1000000000000000000',
        },
        errors: { base: new Error('rpc refused') },
      };

      await renderForm();

      const list = await openSupply(user);

      expect(list.queryByText('Nothing to supply yet')).not.toBeInTheDocument();
    });

    it('shows an empty state, with no chips, when nothing held can be supplied', async () => {
      const user = userEvent.setup();
      const onSwap = vi.fn();

      balances.wallet = {
        ...balances.wallet,
        tokens: [USDT, MEME],
        balances: {
          [USDT.assetId]: '2500000000',
          [MEME.assetId]: '1000000000000000000',
        },
      };

      await renderForm({ onSwap });

      const list = await openSupply(user);

      expect(list.getByText('Nothing to supply yet')).toBeInTheDocument();
      // The fake markets take WETH, held as ETH.
      expect(
        list.getByText(
          'Borrowing takes ETH as collateral. Hold some on any chain and it shows up here.',
        ),
      ).toBeInTheDocument();
      expect(list.queryByRole('group')).not.toBeInTheDocument();

      await user.click(list.getByRole('button', { name: 'Swap for ETH' }));

      expect(onSwap).toHaveBeenCalledOnce();
    });

    it('narrows the rows with the group and chain chips', async () => {
      const user = userEvent.setup();

      await renderForm();

      const list = await openSupply(user);
      const groups = within(list.getByRole('group', { name: 'Token group' }));
      const chains = within(list.getByRole('group', { name: 'Chain' }));
      const row = (symbol: string) =>
        list.queryByRole('button', { name: new RegExp(`^${symbol} `) });

      expect(
        groups.getAllByRole('button').map((chip) => chip.textContent),
      ).toEqual(['All', 'ETH', 'BTC']);
      // Only the chains of balances that can be supplied.
      expect(
        chains.getAllByRole('button').map((chip) => chip.textContent),
      ).toEqual(['All chains', 'Base', 'Ethereum']);

      await user.click(groups.getByRole('button', { name: 'BTC' }));

      expect(groups.getByRole('button', { name: 'BTC' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(row('ETH')).not.toBeInTheDocument();
      expect(row('WETH')).not.toBeInTheDocument();
      expect(
        list.getByText('No tokens match these filters'),
      ).toBeInTheDocument();

      await user.click(groups.getByRole('button', { name: 'All' }));
      await user.click(chains.getByRole('button', { name: 'Base' }));

      expect(row('ETH')).toBeInTheDocument();
      expect(row('WETH')).not.toBeInTheDocument();
    });

    it('picks a supply asset and a borrow asset', async () => {
      const user = userEvent.setup();

      await renderForm();

      const list = await openSupply(user);

      await user.click(list.getByRole('button', { name: /^WETH / }));

      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral WETH Ethereum',
      );
      expect(screen.getByText('Available 0.5 WETH')).toBeInTheDocument();

      await user.click(borrowPicker());

      const borrowList = within(
        screen.getByRole('dialog', { name: 'Choose token to borrow' }),
      );

      expect(
        borrowList.getByRole('button', { name: 'USDC $1.00' }),
      ).toBeInTheDocument();
      // Only the assets: the loan's chain is the market's, never picked here.
      expect(borrowList.queryByRole('group')).not.toBeInTheDocument();

      await user.click(borrowList.getByRole('button', { name: 'USDT $1.00' }));

      // Only Base lends USDT, so Aave's loan moves there.
      expect(borrowPicker()).toHaveAccessibleName(
        'Choose what to borrow USDT Base',
      );
      // The fee is taken from the collateral, not the borrowed USDT.
      expect(feeRow()).toHaveTextContent('WETH');
      expect(
        screen.getByRole('button', { name: /\bAave 5\.10%/ }),
      ).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.queryByRole('button', { name: /\bAave 4\.41%/ }),
      ).not.toBeInTheDocument();
    });

    it('updates the USD value, the amount received and the fee as the amount is typed', async () => {
      const user = userEvent.setup();

      await renderForm();

      await user.type(amountField(), '1');

      // 1 ETH at 1Click's $3,000; 1 WETH at the oracle's $3,000 less the
      // 0.30% fee, 0.997 WETH, at LTV 50%: 1,495.50 USDC.
      expect(screen.getByText('≈ $3,000')).toBeInTheDocument();
      expect(received()).toHaveTextContent('1,496');
      expect(feeRow()).toHaveTextContent('−0.003 WETH');

      await user.type(amountField(), '.5');

      expect(screen.getByText('≈ $4,500')).toBeInTheDocument();
      expect(received()).toHaveTextContent('2,243');
      expect(feeRow()).toHaveTextContent('−0.0045 WETH');
    });

    it('supplies WETH held on another chain as itself', async () => {
      const user = userEvent.setup();

      await renderForm();

      const list = await openSupply(user);

      await user.click(list.getByRole('button', { name: /^WETH / }));
      await user.type(amountField(), '0.5');

      // 0.5 WETH at 1Click's $3,000; the fee is 0.30% of it.
      expect(screen.getByText('≈ $1,500')).toBeInTheDocument();
      expect(feeRow()).toHaveTextContent('−0.0015 WETH');
    });

    it('never borrows the collateral: a USDC holding moves the borrow off USDC', async () => {
      const user = userEvent.setup();
      const USDC = {
        assetId: 'nep141:arb-usdc.omft.near',
        symbol: 'USDC',
        blockchain: 'arb',
        decimals: 6,
        price: 1,
      };

      // USDC is Aave collateral on both chains, as on Base and Arbitrum.
      const usdcCollateral = weth({
        asset: '0x0000000000000000000000000000000000000002',
        symbol: 'USDC',
        decimals: 6,
        assetId: 'nep141:usdc',
        maxLtvBps: 7500,
        liquidationLtvBps: 7800,
        priceBase: USD,
      });

      // The top holding: 10,000 USDC, worth more than the 1.5 ETH.
      holdToken(USDC, '10000000000');

      await renderForm({
        snapshots: withCollateral([FAKE_BASE.id, FAKE_ARB.id], usdcCollateral),
        // Only Base lends USDT, at 5.10%.
        selected: /\bAave 5\.10%/,
      });

      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral USDC Arbitrum',
      );
      expect(borrowPicker()).toHaveAccessibleName(
        'Choose what to borrow USDT Base',
      );
      expect(
        screen.queryByRole('button', { name: /\bAave 4\.41%/ }),
      ).not.toBeInTheDocument();

      await user.click(borrowPicker());

      const borrowList = within(
        screen.getByRole('dialog', { name: 'Choose token to borrow' }),
      );

      expect(
        borrowList.getByRole('button', { name: /^USDT / }),
      ).toBeInTheDocument();
      expect(
        borrowList.queryByRole('button', { name: /^USDC / }),
      ).not.toBeInTheDocument();
    });

    it('shows a skeleton in the picker’s place while the balances load', async () => {
      balances.wallet = {
        ...emptyBalances().wallet,
        status: 'loading',
      };

      await renderForm();

      expect(screen.getByText('Loading balances')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^Select your collateral / }),
      ).not.toBeInTheDocument();
    });

    it('names the chains it could not read, and retries', async () => {
      const user = userEvent.setup();

      balances.wallet = {
        ...balances.wallet,
        errors: { sol: new Error('rpc refused') },
      };

      await renderForm();

      // A warning Banner is a status region.
      const [banner] = screen
        .getAllByRole('status')
        .filter((region) =>
          region.textContent?.includes('Some balances did not load'),
        );

      if (!banner) {
        throw new Error('no balances banner');
      }

      expect(banner).toHaveTextContent('Balances on Solana could not be read.');

      await user.click(
        within(banner).getByRole('button', { name: 'Try again' }),
      );

      expect(balances.wallet.refresh).toHaveBeenCalledOnce();
    });

    it('says the balances did not load when the whole read fails, and retries', async () => {
      const user = userEvent.setup();

      // No data at all: no rows and no per-chain errors.
      balances.wallet = {
        ...emptyBalances().wallet,
        status: 'error',
        error: new Error('tokens request failed'),
      };

      await renderForm();

      const [banner] = screen
        .getAllByRole('status')
        .filter((region) =>
          region.textContent?.includes('Balances did not load'),
        );

      if (!banner) {
        throw new Error('no balances banner');
      }

      expect(banner).toHaveTextContent(
        'Your wallet’s balances could not be read.',
      );

      await user.click(
        within(banner).getByRole('button', { name: 'Try again' }),
      );

      expect(balances.wallet.refresh).toHaveBeenCalledOnce();
    });
  });

  describe('loan to value and recipient', () => {
    const ltvSlider = () =>
      screen.getByRole('slider', { name: 'Loan to value, percent' });

    it('recomputes the borrow amount, the received amount and the fee as the slider moves', async () => {
      const user = userEvent.setup();

      await renderForm();
      await user.type(amountField(), '2');

      expect(screen.getByText('Loan to value · Moderate')).toBeInTheDocument();
      expect(received()).toHaveTextContent('2,991');

      ltvSlider().focus();
      await user.keyboard('{ArrowLeft}');

      // 2 WETH less the 0.30% fee, at $3,000 and LTV 49%: 2,931 USDC; the
      // fee stays 0.006 WETH.
      expect(
        screen.getByText('Loan to value · Conservative'),
      ).toBeInTheDocument();
      // Step 2's figure; the LTV summary tile shows it too.
      expect(
        within(
          screen.getByRole('region', { name: 'Choose what to borrow' }),
        ).getByText('49%'),
      ).toBeInTheDocument();
      expect(received()).toHaveTextContent('2,931');
      expect(feeRow()).toHaveTextContent('−0.006 WETH');
    });

    it('marks the selected market’s liquidation LTV', async () => {
      await renderForm();

      // Aave lends on Arbitrum, the lower APR: liquidation at 82.5%.
      expect(screen.getByText('liq. 82.5%')).toBeInTheDocument();
    });

    it('still works the loan out at LTV 82, above every market’s max', async () => {
      const user = userEvent.setup();

      await renderForm();
      await user.type(amountField(), '2');

      ltvSlider().focus();

      // 50 → 82.
      await user.keyboard('{ArrowRight}'.repeat(32));

      expect(ltvSlider()).toHaveAttribute('aria-valuenow', '82');
      expect(
        screen.getByText('Loan to value · Near liquidation'),
      ).toBeInTheDocument();
      // Step 2's figure; the LTV summary tile shows it too.
      expect(
        within(
          screen.getByRole('region', { name: 'Choose what to borrow' }),
        ).getByText('82%'),
      ).toBeInTheDocument();
      // No provider fits: the first one's chosen chain stands in (the
      // artboard's `|| M[0]`), Aave on Arbitrum, liquidation at 82.5%.
      // 1.994 WETH after the fee: 4,905 USDC.
      expect(screen.getByText('liq. 82.5%')).toBeInTheDocument();
      expect(received()).toHaveTextContent('4,905');
      expect(feeRow()).toHaveTextContent('−0.006 WETH');
      // No market is chosen, so the triggers name no chain.
      expect(supplyPicker()).toHaveAccessibleName(
        'Select your collateral WETH',
      );
      expect(borrowPicker()).toHaveAccessibleName('Choose what to borrow USDC');
      // A stand-in for the figures only: no market is selected.
      expect(
        screen.queryByRole('button', { name: /^Aave /, pressed: true }),
      ).not.toBeInTheDocument();
    });

    it('asks for a recipient on Another wallet and clears it on To your wallet', async () => {
      const user = userEvent.setup();
      const receiveOn = (name: RegExp) => screen.getByRole('radio', { name });

      const address = () =>
        screen.getByRole('textbox', { name: 'Recipient wallet address' });

      await renderForm();

      expect(
        screen.queryByRole('textbox', { name: 'Recipient wallet address' }),
      ).not.toBeInTheDocument();

      await user.click(receiveOn(/^Another wallet/));
      await user.type(address(), 'not-an-address');
      await user.tab();

      expect(address()).toHaveAccessibleDescription(
        'Enter a valid EVM address (0x…)',
      );

      await user.clear(address());
      await user.type(address(), '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21');

      expect(address()).not.toHaveAttribute('aria-invalid');

      await user.click(receiveOn(/^To your wallet/));

      expect(
        screen.queryByRole('textbox', { name: 'Recipient wallet address' }),
      ).not.toBeInTheDocument();

      await user.click(receiveOn(/^Another wallet/));

      expect(address()).toHaveValue('');
    });
  });

  describe('market selection, summary and call to action', () => {
    beforeEach(() => {
      wallet.connect.mockReset().mockResolvedValue(undefined);
    });

    const ltvSlider = () =>
      screen.getByRole('slider', { name: 'Loan to value, percent' });

    const moveLtv = async (
      user: ReturnType<typeof userEvent.setup>,
      keys: string,
    ) => {
      ltvSlider().focus();
      await user.keyboard(keys);
    };

    /** A summary tile's value, by its label. */
    const tile = (label: string) =>
      screen.getByText(label, { selector: 'dt' }).nextElementSibling;

    /** A provider's card: Aave on Arbitrum, or the fake Spark on Base. */
    const market = (name: 'Aave' | 'Spark') =>
      screen.getByRole('button', { name: new RegExp(`\\b${name} \\d`) });

    const cta = (name: string | RegExp) =>
      within(screen.getByRole('region', { name: 'Markets' })).getByRole(
        'button',
        { name },
      );

    it('shows the selected market’s LTV, liquidation price and LTV, and health', async () => {
      const user = userEvent.setup();

      await renderForm({ more: [createFakeSparkAdapter()] });

      // Nothing borrowed yet: no liquidation price.
      expect(tile('LTV')).toHaveTextContent('50%');
      expect(tile('Liquidation')).toHaveTextContent('—at 82.5% LTV');
      expect(tile('Health')).toHaveTextContent('1.65');

      await user.type(amountField(), '2');

      // Aave on Arbitrum (BEST): 2,991 USDC against 1.994 WETH (2 less the
      // fee), liquidated at 82.5%, so when WETH is at $1,818.18; health
      // 82.5 ÷ 50.
      expect(tile('Liquidation')).toHaveTextContent('$1,818at 82.5% LTV');
      expect(tile('Health')).toHaveTextContent('1.65');

      await user.click(market('Spark'));

      // Spark: liquidation at 81%, so at $1,851.85; health 81 ÷ 50.
      expect(market('Spark')).toHaveAttribute('aria-pressed', 'true');
      expect(market('Aave')).toHaveAttribute('aria-pressed', 'false');
      expect(tile('Liquidation')).toHaveTextContent('$1,852at 81% LTV');
      expect(tile('Health')).toHaveTextContent('1.62');
    });

    it('shows "—" for health at LTV 0', async () => {
      const user = userEvent.setup();

      await renderForm();
      await moveLtv(user, '{Home}');

      expect(tile('LTV')).toHaveTextContent('0%');
      expect(tile('Health')).toHaveTextContent('—');
    });

    it('falls back to BEST when the picked provider stops fitting the LTV', async () => {
      const user = userEvent.setup();

      await renderForm({ more: [createFakeSparkAdapter()] });
      await user.click(market('Spark'));

      expect(market('Spark')).toHaveAttribute('aria-pressed', 'true');

      // 50 → 80: above Spark's max of 79%, within Aave on Arbitrum's 80%.
      await moveLtv(user, '{ArrowRight}'.repeat(30));

      expect(market('Spark')).toBeDisabled();
      expect(market('Spark')).toHaveTextContent('MAX 79%');
      expect(market('Aave')).toHaveAttribute('aria-pressed', 'true');
      expect(market('Aave')).toHaveTextContent('BEST');
      expect(screen.getByText('liq. 82.5%')).toBeInTheDocument();
      // 82.5 ÷ 80, rounded down.
      expect(tile('Health')).toHaveTextContent('1.03');

      // Back within Spark's max: the pick holds again.
      await moveLtv(user, '{ArrowLeft}');

      expect(market('Spark')).toHaveAttribute('aria-pressed', 'true');
      expect(tile('Health')).toHaveTextContent('1.02');
    });

    it('selects nothing until every market has loaded, as the list does', async () => {
      const user = userEvent.setup();
      let loadArbitrum: () => void = () => {};
      const arbitrumLoaded = new Promise<void>((resolve) => {
        loadArbitrum = resolve;
      });

      const adapter = createFakeAdapter({
        getMarketSnapshot: async (read) => {
          const found = SNAPSHOTS[read.id];

          if (!found) {
            throw new Error(`no snapshot for ${read.id}`);
          }

          // Arbitrum, the cheaper market, answers last.
          if (read.id === FAKE_ARB.id) {
            await arbitrumLoaded;
          }

          return found;
        },
      });

      render(
        <QueryClientProvider client={createTestQueryClient()}>
          <MarketAdaptersProvider adapters={[adapter]}>
            <NewLoanForm />
          </MarketAdaptersProvider>
        </QueryClientProvider>,
      );

      // Base alone has loaded: Aave's card waits for Arbitrum, so its
      // chain does not jump.
      await screen.findByText('Loading Aave');
      await user.type(amountField(), '2');

      // No selection, so no figures from Base yet.
      expect(
        screen.queryByRole('button', { name: /Aave on/ }),
      ).not.toBeInTheDocument();
      expect(tile('Health')).toHaveTextContent('—');
      expect(tile('Liquidation')).toHaveTextContent('—');
      expect(received()).toHaveTextContent('0');

      loadArbitrum();

      // Then Aave on Arbitrum, its chosen chain, everywhere at once.
      expect(
        await screen.findByRole('button', {
          name: /\bAave 4\.41%/,
          pressed: true,
        }),
      ).toBeInTheDocument();
      expect(tile('Liquidation')).toHaveTextContent('$1,818at 82.5% LTV');
      expect(received()).toHaveTextContent('2,991');
    });

    describe('not connected', () => {
      it('offers to connect on the selected market, and opens the wallet', async () => {
        const user = userEvent.setup();

        await renderForm();

        const button = cta('Connect wallet to borrow on Aave');

        expect(button).toBeEnabled();
        // The lime market chip.
        expect(within(button).getByText('Aave')).toBeInTheDocument();

        await user.click(button);

        expect(wallet.connect).toHaveBeenCalledOnce();
      });
    });

    describe('connected', () => {
      beforeEach(() => {
        setConnected(true);
        holdBalances();
      });

      it('asks for an amount', async () => {
        await renderForm();

        expect(cta('Enter an amount')).toBeDisabled();
      });

      it('says the balance is too low for an amount above it', async () => {
        const user = userEvent.setup();

        await renderForm();
        // 1.5 ETH held.
        await user.type(amountField(), '2');

        expect(cta('Insufficient balance')).toBeDisabled();
      });

      it('does not say the balance is too low when the balances did not load', async () => {
        const user = userEvent.setup();

        balances.wallet = {
          ...emptyBalances().wallet,
          status: 'error',
          error: new Error('tokens request failed'),
        };

        await renderForm();
        await user.type(amountField(), '2');

        expect(
          screen.queryByRole('button', { name: 'Insufficient balance' }),
        ).not.toBeInTheDocument();
      });

      it('disables every market and the CTA at an LTV above every market’s max', async () => {
        const user = userEvent.setup();

        await renderForm();
        await user.type(amountField(), '1');
        // 50 → 82, as Web-Borrow-HighLtv.
        await moveLtv(user, '{ArrowRight}'.repeat(32));

        expect(market('Aave')).toBeDisabled();
        // Arbitrum's max, the chain Aave lends on.
        expect(market('Aave')).toHaveTextContent('MAX 80%');
        expect(screen.queryByText('BEST')).not.toBeInTheDocument();
        expect(cta('LTV too high')).toBeDisabled();
        // Aave's chosen chain stands in for the figures (`|| M[0]`):
        // 82.5 ÷ 82, rounded down.
        expect(tile('LTV')).toHaveTextContent('82%');
        expect(tile('Health')).toHaveTextContent('1.00');
      });

      describe('field errors', () => {
        const BALANCE_ERROR =
          'Insufficient balance. Reduce the amount or add funds.';

        const LTV_ERROR =
          'LTV too high: no market lends at this loan to value. Lower the LTV to borrow.';

        /** The alert holding `text`, or none. */
        const alertWith = (text: string) =>
          screen
            .queryAllByRole('alert')
            .find((alert) => alert.textContent === text);

        it('says under the amount that the balance is too low, linked to the field, until the amount fits', async () => {
          const user = userEvent.setup();

          await renderForm();

          // Before the error, its alert is already there, empty, so its
          // text is announced when it appears.
          const before = screen.getAllByRole('alert');

          expect(amountField()).not.toHaveAttribute('aria-invalid');
          expect(amountField()).not.toHaveAttribute('aria-describedby');

          // 1.5 ETH held.
          await user.type(amountField(), '2');

          const message = alertWith(BALANCE_ERROR);

          expect(before).toContain(message);
          expect(message).toBeVisible();
          expect(message).toHaveClass('text-neg');
          expect(amountField()).toHaveAttribute('aria-invalid', 'true');
          expect(amountField()).toHaveAccessibleDescription(BALANCE_ERROR);
          // Not linked to the LTV slider.
          expect(ltvSlider()).not.toHaveAttribute('aria-invalid');
          expect(ltvSlider()).not.toHaveAccessibleDescription(
            expect.stringContaining(BALANCE_ERROR),
          );

          await user.clear(amountField());
          await user.type(amountField(), '1');

          expect(alertWith(BALANCE_ERROR)).toBeUndefined();
          expect(amountField()).not.toHaveAttribute('aria-invalid');
          expect(amountField()).not.toHaveAttribute('aria-describedby');
          expect(cta(/^Borrow /)).toBeEnabled();
        });

        it('says under the slider that the LTV is too high, linked to it, until the LTV fits', async () => {
          const user = userEvent.setup();

          await renderForm();
          await user.type(amountField(), '1');

          expect(ltvSlider()).not.toHaveAttribute('aria-invalid');

          // Before the error, its alert is already there, empty.
          const before = screen.getAllByRole('alert');

          // 50 → 82, above Aave's 80% max.
          await moveLtv(user, '{ArrowRight}'.repeat(32));

          const message = alertWith(LTV_ERROR);

          expect(before).toContain(message);
          expect(message).toBeVisible();
          expect(message).toHaveClass('text-neg');
          expect(ltvSlider()).toHaveAttribute('aria-invalid', 'true');
          expect(ltvSlider()).toHaveAccessibleDescription(
            expect.stringContaining(LTV_ERROR),
          );
          // The slider keeps focus as it turns invalid.
          expect(ltvSlider()).toHaveFocus();
          // Not linked to the amount.
          expect(amountField()).not.toHaveAttribute('aria-invalid');
          expect(amountField()).not.toHaveAttribute('aria-describedby');

          // 82 → 80, Aave's max.
          await user.keyboard('{ArrowLeft}{ArrowLeft}');

          expect(alertWith(LTV_ERROR)).toBeUndefined();
          expect(ltvSlider()).not.toHaveAttribute('aria-invalid');
          expect(ltvSlider()).not.toHaveAccessibleDescription(
            expect.stringContaining(LTV_ERROR),
          );
          expect(cta(/^Borrow /)).toBeEnabled();
        });

        /**
         * Waits until `atomic`'s routes answered and the amount settled
         * (`ROUTE_AMOUNT_DEBOUNCE_MS`), so the next edit is debounced and
         * its routes are checked again (`refreshing`). Typed at once after
         * render, an amount is checked without the wait.
         */
        const routesAnsweredFor = async (atomic: bigint) => {
          await new Promise((resolve) => {
            setTimeout(resolve, ROUTE_AMOUNT_DEBOUNCE_MS + 50);
          });
          await waitFor(() =>
            expect(vi.mocked(quoteRoute)).toHaveBeenCalledWith(
              expect.objectContaining({ amount: atomic.toString() }),
            ),
          );
          await waitFor(() =>
            expect(
              within(
                screen.getByRole('region', { name: 'Markets' }),
              ).queryByRole('button', { name: 'Finding the best market…' }),
            ).not.toBeInTheDocument(),
          );
        };

        it('keeps the balance error while an edit leaves the amount too high and the routes are checked again', async () => {
          const user = userEvent.setup();

          await renderForm();
          // 1.5 ETH held.
          await user.type(amountField(), '2');
          await routesAnsweredFor(2n * 10n ** 18n);

          const message = alertWith(BALANCE_ERROR);

          expect(message).toBeVisible();

          // 25, still too high: the routes are checked again for it.
          await user.type(amountField(), '5');

          expect(cta('Finding the best market…')).toBeDisabled();
          // The same alert, never emptied, so not announced again.
          expect(alertWith(BALANCE_ERROR)).toBe(message);
          expect(amountField()).toHaveAttribute('aria-invalid', 'true');
          expect(amountField()).toHaveAccessibleDescription(BALANCE_ERROR);
        });

        it('keeps the LTV error while the amount is edited and the routes are checked again', async () => {
          const user = userEvent.setup();

          await renderForm();
          await user.type(amountField(), '1');
          // 50 → 82, above Aave's 80% max.
          await moveLtv(user, '{ArrowRight}'.repeat(32));
          await routesAnsweredFor(10n ** 18n);

          expect(alertWith(LTV_ERROR)).toBeVisible();

          // 1.2: still within the balance, and the LTV still too high.
          await user.type(amountField(), '.2');

          expect(cta('Finding the best market…')).toBeDisabled();
          expect(alertWith(LTV_ERROR)).toBeVisible();
          expect(ltvSlider()).toHaveAttribute('aria-invalid', 'true');
          expect(ltvSlider()).toHaveAccessibleDescription(
            expect.stringContaining(LTV_ERROR),
          );
        });
      });

      it('asks for a recipient while the address is empty or invalid', async () => {
        const user = userEvent.setup();

        await renderForm();
        await user.type(amountField(), '1');
        await user.click(
          screen.getByRole('radio', { name: /^Another wallet/ }),
        );

        expect(cta('Enter recipient address')).toBeDisabled();

        const address = screen.getByRole('textbox', {
          name: 'Recipient wallet address',
        });

        await user.type(address, '0x1234');

        expect(cta('Enter recipient address')).toBeDisabled();

        await user.clear(address);
        await user.type(address, '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21');

        expect(cta('Borrow 1,496 USDC on Aave')).toBeEnabled();
      });

      it('shows the loan it is ready to make, and hands it to onBorrow', async () => {
        const user = userEvent.setup();
        const onBorrow = vi.fn();

        await renderForm({ onBorrow });
        // 1 ETH less the 0.30% fee at $3,000, LTV 50%, on Arbitrum:
        // 1,495.50 USDC.
        await user.type(amountField(), '1');

        const button = cta('Borrow 1,496 USDC on Aave');

        expect(button).toBeEnabled();
        expect(within(button).getByText('Aave')).toBeInTheDocument();

        await user.click(button);

        expect(wallet.connect).not.toHaveBeenCalled();
        expect(onBorrow).toHaveBeenCalledOnce();
        expect(onBorrow.mock.lastCall?.[0]).toMatchObject({
          market: FAKE_ARB,
          collateral: { symbol: 'WETH' },
          borrow: { symbol: 'USDC' },
          origin: { assetId: ETH.assetId, chain: 'base', decimals: 18 },
          amount: 10n ** 18n,
          ltv: 50,
          estimatedBorrowAmount: 1_495_500_000n,
          recipient: undefined,
          paid: { symbol: 'ETH' },
        });
      });
    });
  });
});
