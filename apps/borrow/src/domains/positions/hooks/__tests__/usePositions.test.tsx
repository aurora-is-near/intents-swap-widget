import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { Address } from 'viem';

import {
  createFakeAdapter,
  createTestQueryClient,
  FAKE_ARB,
  FAKE_BASE,
  usdc,
  weth,
} from '@/tests/fakeMarkets';
import { EVM_WALLET, INTERMEDIARY } from '@/tests/fakePositions';
import { MarketAdaptersProvider } from '@/domains/markets/providers/MarketAdaptersProvider';
import type {
  LendingMarket,
  LendingMarketAdapter,
  MarketUserPosition,
} from '@/domains/markets/types';
import type { WalletFamily } from '@/domains/wallet/types';

import { usePositions } from '../usePositions';
import { usePositionsCount } from '../usePositionsCount';
import { useRefreshPositionsOnDone } from '../useRefreshPositions';

const wallet = vi.hoisted(() => ({
  address: undefined as string | undefined,
  isConnected: false,
  family: null as WalletFamily | null,
  connect: () => {},
  disconnect: () => {},
}));

const intents = vi.hoisted(() => ({
  getIntermediary: vi.fn(async (_address: string, _options?: unknown) => ({
    evm: '0x00000000000000000000000000000000000000AA',
  })),
}));

vi.mock('@/domains/wallet/hooks/useWallet', async () =>
  (await import('@/tests/walletMock')).createWalletMock(wallet),
);

vi.mock('@aurora-is-near/intents-connect/react', () => ({
  useIntentsConnect: () => ({ api: intents, wallet: null }),
}));

const WETH = weth().asset;
const USDC = usdc().asset;

/** What a market's position read returns: these balances, 0 for the rest. */
const holding =
  (balances: Record<string, { supplied?: bigint; variableDebt?: bigint }>) =>
  (assets: readonly Address[]): MarketUserPosition => ({
    blockNumber: 1n,
    reserves: assets.map((asset) => ({
      asset,
      supplied: balances[asset]?.supplied ?? 0n,
      variableDebt: balances[asset]?.variableDebt ?? 0n,
    })),
  });

/** 1 WETH against 1,200 USDC. */
const LOAN = holding({
  [WETH]: { supplied: 10n ** 18n },
  [USDC]: { variableDebt: 1_200_000_000n },
});

/** 0.25 WETH and no debt. */
const REPAID = holding({ [WETH]: { supplied: 25n * 10n ** 16n } });

const NOTHING = holding({});

type Read = (
  market: LendingMarket,
  assets: readonly Address[],
) => Promise<MarketUserPosition>;

const readUserPosition =
  vi.fn<NonNullable<LendingMarketAdapter['readUserPosition']>>();

/** Each market's read: Base holds the loan, Arbitrum nothing, unless set. */
const setReads = (read: Read) => {
  readUserPosition.mockImplementation((market, _owner, assets) =>
    read(market, assets),
  );
};

let adapters: LendingMarketAdapter[] = [];

const render = <T, P = undefined>(hook: (props: P) => T, initialProps?: P) => {
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MarketAdaptersProvider adapters={adapters}>
        {children}
      </MarketAdaptersProvider>
    </QueryClientProvider>
  );

  return { client, ...renderHook(hook, { wrapper, initialProps }) };
};

const connect = (family: WalletFamily, address: string) => {
  Object.assign(wallet, { address, isConnected: true, family });
};

beforeEach(() => {
  // A local .env may set the dev override; these tests read the wallet.
  vi.stubEnv('VITE_DEBUG_POSITIONS_OWNER', '');
  readUserPosition.mockReset();
  setReads(async (market, assets) =>
    market.id === FAKE_BASE.id ? LOAN(assets) : NOTHING(assets),
  );
  adapters = [createFakeAdapter({ readUserPosition })];
  Object.assign(wallet, {
    address: undefined,
    isConnected: false,
    family: null,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  intents.getIntermediary.mockClear();
});

describe('usePositions', () => {
  it('is idle and reads nothing without a wallet', () => {
    const { result } = render(usePositions);

    expect(result.current.status).toBe('idle');
    expect(readUserPosition).not.toHaveBeenCalled();
  });

  it("reads the intermediary's position in every market, priced from its snapshot", async () => {
    connect('evm', EVM_WALLET);

    const { result } = render(usePositions);

    await waitFor(() => expect(result.current.status).toBe('success'));

    expect(intents.getIntermediary).toHaveBeenCalledWith(EVM_WALLET, {
      publicKey: undefined,
    });
    // The wallet's own loans, opened elsewhere, are not read.
    expect(
      readUserPosition.mock.calls.map(([market, owner, assets]) => [
        market.id,
        owner,
        assets,
      ]),
    ).toEqual([
      [FAKE_BASE.id, INTERMEDIARY, [WETH, USDC]],
      [FAKE_ARB.id, INTERMEDIARY, [WETH, USDC]],
    ]);

    expect(result.current.positions).toHaveLength(1);
    expect(result.current.positions[0]).toMatchObject({
      id: `${FAKE_BASE.id}:${INTERMEDIARY}`,
      marketId: FAKE_BASE.id,
      network: 'base',
      owner: INTERMEDIARY,
      manageable: true,
      collateralUsd: 3000,
      debtUsd: 1200,
      ltv: 0.4,
      liquidationLtv: 0.81,
      borrowApr: 0.0485,
      status: 'active',
    });
    expect(result.current.positions[0]?.health).toBeCloseTo(2.025);
    expect(result.current.positions[0]?.interestPerYearUsd).toBeCloseTo(58.2);
  });

  it('shows a repaid loan: collateral left, no debt', async () => {
    connect('sol', 'So1anaWa11et');
    setReads(async (market, assets) =>
      market.id === FAKE_ARB.id ? REPAID(assets) : NOTHING(assets),
    );

    const { result } = render(usePositions);

    await waitFor(() => expect(result.current.status).toBe('success'));

    expect(result.current.positions).toEqual([
      expect.objectContaining({
        marketId: FAKE_ARB.id,
        status: 'repaid',
        debt: [],
        collateralUsd: 750,
        health: null,
      }),
    ]);
  });

  it('keeps the loans read when another read fails', async () => {
    connect('sol', 'So1anaWa11et');
    setReads(async (market, assets) => {
      if (market.id === FAKE_ARB.id) {
        throw new Error('rpc down');
      }

      return LOAN(assets);
    });

    const { result } = render(usePositions);

    await waitFor(() => expect(result.current.partial).toBe(true));

    expect(result.current.status).toBe('success');
    expect(result.current.positions).toHaveLength(1);
  });

  it('is an error when every read fails', async () => {
    connect('sol', 'So1anaWa11et');
    setReads(async () => {
      throw new Error('rpc down');
    });

    const { result } = render(usePositions);

    await waitFor(() => expect(result.current.status).toBe('error'));
  });

  it('reads a failed market again on refetch', async () => {
    connect('sol', 'So1anaWa11et');
    setReads(async () => {
      throw new Error('rpc down');
    });

    const { result } = render(usePositions);

    await waitFor(() => expect(result.current.status).toBe('error'));

    setReads(async (_market, assets) => LOAN(assets));
    act(() => result.current.refetch());

    await waitFor(() => expect(result.current.positions).toHaveLength(2));

    expect(result.current.status).toBe('success');
  });

  it('has no loans for an adapter that cannot read positions', async () => {
    connect('sol', 'So1anaWa11et');
    adapters = [createFakeAdapter()];

    const { result } = render(usePositions);

    await waitFor(() => expect(result.current.status).toBe('success'));

    expect(result.current.positions).toEqual([]);
  });

  it('is an error when the intermediary cannot be looked up', async () => {
    connect('sol', 'So1anaWa11et');
    intents.getIntermediary.mockRejectedValueOnce(new Error('down'));

    const { result } = render(usePositions);

    await waitFor(() => expect(result.current.status).toBe('error'));
  });

  it('reads the dev override instead of the intermediary in dev', async () => {
    vi.stubEnv(
      'VITE_DEBUG_POSITIONS_OWNER',
      '0x00000000000000000000000000000000000000CC',
    );
    connect('evm', EVM_WALLET);

    const { result } = render(usePositions);

    await waitFor(() => expect(result.current.status).toBe('success'));

    expect(readUserPosition.mock.calls.map(([, owner]) => owner)).toEqual([
      '0x00000000000000000000000000000000000000cc',
      '0x00000000000000000000000000000000000000cc',
    ]);
    expect(intents.getIntermediary).not.toHaveBeenCalled();
  });

  it('ignores the dev override outside dev', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv(
      'VITE_DEBUG_POSITIONS_OWNER',
      '0x00000000000000000000000000000000000000CC',
    );
    connect('sol', 'So1anaWa11et');

    const { result } = render(usePositions);

    await waitFor(() => expect(result.current.status).toBe('success'));

    expect(readUserPosition.mock.calls.map(([, owner]) => owner)).toEqual([
      INTERMEDIARY,
      INTERMEDIARY,
    ]);
  });
});

describe('usePositionsCount', () => {
  it('counts loans, repaid ones included, and keeps the count on error', async () => {
    connect('sol', 'So1anaWa11et');
    setReads(async (market, assets) =>
      market.id === FAKE_BASE.id ? LOAN(assets) : REPAID(assets),
    );

    const { result, client } = render(usePositionsCount);

    expect(result.current).toBeUndefined();

    await waitFor(() => expect(result.current).toBe(2));

    setReads(async () => {
      throw new Error('down');
    });
    await act(() => client.refetchQueries({ queryKey: ['positions'] }));

    expect(result.current).toBe(2);
  });

  it("drops the count when the wallet changes, rather than show the old one's", async () => {
    connect('sol', 'So1anaWa11et');

    const { result, rerender } = render(usePositionsCount);

    await waitFor(() => expect(result.current).toBe(1));

    // Another wallet whose intermediary is still being looked up.
    intents.getIntermediary.mockImplementationOnce(() => new Promise(() => {}));
    connect('sol', 'An0therWa11et');
    rerender(undefined);

    expect(result.current).toBeUndefined();
  });
});

describe('useRefreshPositionsOnDone', () => {
  beforeEach(() => {
    adapters = [
      createFakeAdapter({
        listMarkets: () => Promise.resolve([FAKE_BASE]),
        readUserPosition,
      }),
    ];
  });

  it('refreshes once per done borrow', async () => {
    connect('sol', 'So1anaWa11et');

    const { result, rerender } = render(({ done }: { done?: string }) => {
      useRefreshPositionsOnDone(
        done ? { kind: 'done', executionId: done } : { kind: 'pending' },
      );

      return usePositions();
    }, {});

    await waitFor(() => expect(result.current.status).toBe('success'));
    readUserPosition.mockClear();

    rerender({ done: 'exec-1' });
    await waitFor(() => expect(readUserPosition).toHaveBeenCalledTimes(1));

    rerender({ done: 'exec-1' });
    rerender({ done: undefined });

    expect(readUserPosition).toHaveBeenCalledTimes(1);
  });

  it('reads positions again as the RPC catches up', async () => {
    connect('sol', 'So1anaWa11et');

    const { result, rerender } = render(({ done }: { done?: string }) => {
      useRefreshPositionsOnDone(
        done ? { kind: 'done', executionId: done } : { kind: 'pending' },
      );

      return usePositions();
    }, {});

    await waitFor(() => expect(result.current.status).toBe('success'));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    readUserPosition.mockClear();

    // The dialog closing after done does not stop the follow-ups.
    rerender({ done: 'exec-1' });
    rerender({ done: undefined });
    await waitFor(() => expect(readUserPosition).toHaveBeenCalledTimes(1));

    await act(() => vi.advanceTimersByTimeAsync(10_000));
    await waitFor(() => expect(readUserPosition).toHaveBeenCalledTimes(2));

    await act(() => vi.advanceTimersByTimeAsync(20_000));
    await waitFor(() => expect(readUserPosition).toHaveBeenCalledTimes(3));
  });

  it('keeps the follow-ups after the page unmounts (View position)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const { client, unmount } = render(() =>
      useRefreshPositionsOnDone({ kind: 'done', executionId: 'exec-2' }),
    );

    const invalidate = vi.spyOn(client, 'invalidateQueries');

    unmount();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['positions'] });
  });
});
