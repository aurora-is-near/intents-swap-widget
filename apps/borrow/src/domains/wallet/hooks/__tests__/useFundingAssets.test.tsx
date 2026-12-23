import { act, renderHook } from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vitest';
import type {
  UseSupportedTokensResult,
  UseWalletBalancesOptions,
  UseWalletBalancesResult,
} from '@aurora-is-near/intents-connect/react';

import {
  useFundingAssets,
  WALLET_BALANCES_REFRESH_MS,
} from '../useFundingAssets';
import type { FundingAssets } from '../../types';

const ETH = {
  assetId: 'nep141:eth.omft.near',
  symbol: 'ETH',
  blockchain: 'eth',
  decimals: 18,
  price: 3000,
};

const MEME = {
  assetId: 'nep141:base-meme.omft.near',
  symbol: 'MEME',
  blockchain: 'base',
  decimals: 18,
  contractAddress: '0x0000000000000000000000000000000000000001',
  price: 0.5,
};

// Filled before each test.
const mocks = vi.hoisted(
  () =>
    ({}) as {
      wallet: UseWalletBalancesResult;
      walletOptions?: UseWalletBalancesOptions;
      supported: UseSupportedTokensResult;
      /** The provider wallet's address; none while disconnected. */
      account: { address?: string };
    },
);

vi.mock('@aurora-is-near/intents-connect/react', async () => {
  const { createContext } = await import('react');

  return {
    useWalletBalances: (options?: UseWalletBalancesOptions) => {
      mocks.walletOptions = options;

      return mocks.wallet;
    },
    useSupportedTokens: () => mocks.supported,
    // No provider in these tests: the default value stands in for it, with
    // the wallet of `mocks.account`.
    IntentsConnectContext: createContext({
      get wallet() {
        const { address } = mocks.account;

        return address
          ? { signingStandard: 'erc191', getAddress: () => address }
          : null;
      },
    }),
  };
});

const OTHER_ADDRESS = '0x0000000000000000000000000000000000000002';

/** Sets the tab's visibility and tells the page, as a browser would. */
const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  mocks.wallet = {
    balances: {
      [MEME.assetId]: '1000000000000000000',
      [ETH.assetId]: '1000000000000000000',
    },
    errors: { sol: new Error('rpc refused') },
    tokens: [ETH, MEME],
    status: 'success',
    refresh: vi.fn(() => Promise.resolve()),
  };
  mocks.supported = {
    origins: [{ assetId: ETH.assetId }],
    destinations: [],
    status: 'success',
    refresh: vi.fn(() => Promise.resolve()),
  };
  mocks.account = { address: '0x0000000000000000000000000000000000000001' };
  mocks.walletOptions = undefined;
});

afterEach(() => {
  // Back to jsdom's own `document.hidden`.
  Reflect.deleteProperty(document, 'hidden');
});

describe('useFundingAssets', () => {
  it('returns the wallet rows, unread chains and status', () => {
    const { result } = renderHook(() => useFundingAssets());

    expectTypeOf(result.current).toEqualTypeOf<FundingAssets>();

    expect(result.current.status).toBe('ready');
    expect(result.current.unreadChains).toEqual(['sol']);
    expect(result.current.rows).toEqual([
      expect.objectContaining({
        symbol: 'ETH',
        amount: 10n ** 18n,
        usdValue: 3000,
        unavailableReason: undefined,
      }),
      expect.objectContaining({
        symbol: 'MEME',
        usdValue: 0.5,
        unavailableReason: 'Not supported yet',
      }),
    ]);
  });

  it('marks nothing unavailable until the supported tokens load', () => {
    mocks.supported = { ...mocks.supported, status: 'loading', origins: [] };

    const { result } = renderHook(() => useFundingAssets());

    expect(
      result.current.rows.every((row) => row.unavailableReason === undefined),
    ).toBe(true);
  });

  it.each([
    ['idle', 'idle'],
    ['loading', 'loading'],
    ['error', 'error'],
  ] as const)('maps the wallet status %s to %s', (from, to) => {
    mocks.wallet = { ...mocks.wallet, status: from };

    const { result } = renderHook(() => useFundingAssets());

    expect(result.current.status).toBe(to);
  });

  it('refresh reads the wallet balances again', () => {
    const { result } = renderHook(() => useFundingAssets());

    result.current.refresh();

    expect(mocks.wallet.refresh).toHaveBeenCalledOnce();
  });

  it('polls the wallet balances every WALLET_BALANCES_REFRESH_MS', () => {
    renderHook(() => useFundingAssets());

    expect(WALLET_BALANCES_REFRESH_MS).toBe(30_000);
    expect(mocks.walletOptions).toEqual({
      refreshIntervalMs: WALLET_BALANCES_REFRESH_MS,
    });
  });

  it.each(['loading', 'error'] as const)(
    'stays ready with the last balances while a refresh is %s',
    (refreshStatus) => {
      const { result, rerender } = renderHook(() => useFundingAssets());
      const { rows } = result.current;

      // The SDK keeps the data while a refresh of the same wallet runs or
      // after it fails.
      mocks.wallet = { ...mocks.wallet, status: refreshStatus };
      rerender();

      expect(result.current.status).toBe('ready');
      expect(result.current.rows).toEqual(rows);
    },
  );

  it('reports loading again for a new wallet until its balances load', () => {
    const { result, rerender } = renderHook(() => useFundingAssets());

    expect(result.current.status).toBe('ready');

    mocks.account = { ...mocks.account, address: OTHER_ADDRESS };
    mocks.wallet = { ...mocks.wallet, balances: {}, status: 'loading' };
    rerender();

    expect(result.current.status).toBe('loading');

    mocks.wallet = { ...mocks.wallet, status: 'error' };
    rerender();

    expect(result.current.status).toBe('error');
  });

  it('reads idle once the wallet disconnects', () => {
    const { result, rerender } = renderHook(() => useFundingAssets());

    mocks.account = {};
    mocks.wallet = { ...mocks.wallet, balances: {}, status: 'idle' };
    rerender();

    expect(result.current.status).toBe('idle');
  });

  it('reads the balances again when the tab becomes visible', () => {
    renderHook(() => useFundingAssets());

    act(() => setHidden(true));

    expect(mocks.wallet.refresh).not.toHaveBeenCalled();

    act(() => setHidden(false));

    expect(mocks.wallet.refresh).toHaveBeenCalledOnce();
  });

  it('uses the latest refresh when the tab becomes visible', () => {
    const { rerender } = renderHook(() => useFundingAssets());
    const first = mocks.wallet.refresh;

    mocks.wallet = { ...mocks.wallet, refresh: vi.fn(() => Promise.resolve()) };
    rerender();
    act(() => setHidden(false));

    expect(first).not.toHaveBeenCalled();
    expect(mocks.wallet.refresh).toHaveBeenCalledOnce();
  });

  it('does not read on visibility without a wallet or after unmount', () => {
    mocks.account = {};

    const { rerender, unmount } = renderHook(() => useFundingAssets());

    act(() => setHidden(false));

    expect(mocks.wallet.refresh).not.toHaveBeenCalled();

    mocks.account = { address: '0x0000000000000000000000000000000000000001' };
    rerender();
    unmount();
    act(() => setHidden(false));

    expect(mocks.wallet.refresh).not.toHaveBeenCalled();
  });
});
