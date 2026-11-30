import { IntentsApiError } from '@aurora-is-near/intents-connect';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { createTestQueryClient } from '@/tests/fakeMarkets';
import type { FundingAsset } from '@/domains/wallet/types';

import { quoteRoute } from '../../utils/quoteRoute';
import { ROUTE_AMOUNT_DEBOUNCE_MS, useRouteChecks } from '../useRouteChecks';
import type { RouteCandidate } from '../../model/routes';

const ETH_ON_BASE: FundingAsset = {
  assetId: 'nep141:base.omft.near',
  symbol: 'ETH',
  chain: 'base',
  decimals: 18,
  amount: 10n ** 18n,
};

const WALLET = '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21';

const CANDIDATES: RouteCandidate[] = [
  { marketId: 'aave-v3:base', destinationAssetId: 'nep141:base.omft.near' },
  { marketId: 'aave-v3:arb', destinationAssetId: 'nep141:arb.omft.near' },
];

const NO_LIQUIDITY = new IntentsApiError('No liquidity available', 400, {
  message: 'No liquidity available',
});

type Props = { origin?: FundingAsset; amount: bigint };

const renderChecks = (initial: Props) => {
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  return renderHook(
    ({ origin, amount }: Props) =>
      useRouteChecks({
        origin,
        refundTo: WALLET,
        amount,
        candidates: CANDIDATES,
      }),
    { wrapper, initialProps: initial },
  );
};

/** The quote stub: no route to Arbitrum, Base quoted. */
const closeArbitrum = () =>
  vi.mocked(quoteRoute).mockImplementation(async (request) => {
    if (request.destinationAsset === 'nep141:arb.omft.near') {
      throw NO_LIQUIDITY;
    }

    return {} as never;
  });

afterEach(() => {
  window.history.replaceState(null, '', '/');
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('useRouteChecks', () => {
  it('quotes each market at once and reads "No liquidity" as no route', async () => {
    closeArbitrum();

    const { result } = renderChecks({
      origin: ETH_ON_BASE,
      amount: ETH_ON_BASE.amount,
    });

    await waitFor(() => {
      expect(Object.fromEntries(result.current.statuses)).toEqual({
        'aave-v3:base': 'ok',
        'aave-v3:arb': 'none',
      });
    });

    expect(vi.mocked(quoteRoute)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(quoteRoute).mock.calls[0]?.[0]).toMatchObject({
      dry: true,
      originAsset: 'nep141:base.omft.near',
      destinationAsset: 'nep141:base.omft.near',
      amount: '1000000000000000000',
      refundTo: WALLET,
    });
  });

  it('counts a failure that cannot tell as a route, logging it with ?debug=true', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const failure = new Error('network down');

    window.history.replaceState(null, '', '/?debug=true');
    vi.mocked(quoteRoute).mockRejectedValue(failure);

    const { result } = renderChecks({
      origin: ETH_ON_BASE,
      amount: ETH_ON_BASE.amount,
    });

    await waitFor(() => {
      expect([...result.current.statuses.values()]).toEqual(['ok', 'ok']);
    });

    expect(info).toHaveBeenCalledWith(
      '[Borrow debug] Route check could not tell',
      {
        originAsset: ETH_ON_BASE.assetId,
        destinationAssetId: 'nep141:arb.omft.near',
        error: failure,
      },
    );
  });

  it('logs nothing for a closed route', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});

    window.history.replaceState(null, '', '/?debug=true');
    closeArbitrum();

    const { result } = renderChecks({
      origin: ETH_ON_BASE,
      amount: ETH_ON_BASE.amount,
    });

    await waitFor(() => {
      expect(result.current.statuses.get('aave-v3:arb')).toBe('none');
    });

    expect(info).not.toHaveBeenCalled();
  });

  it('checks nothing without a held balance', async () => {
    const { result } = renderChecks({ origin: undefined, amount: 0n });

    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });

    expect(result.current.statuses.size).toBe(0);
    expect(vi.mocked(quoteRoute)).not.toHaveBeenCalled();
  });

  it('keeps the last answers while a new amount settles and is checked', async () => {
    closeArbitrum();

    const { result, rerender } = renderChecks({
      origin: ETH_ON_BASE,
      amount: ETH_ON_BASE.amount,
    });

    await waitFor(() => {
      expect(result.current.statuses.size).toBe(2);
    });

    // The next check never answers: the last answers must still stand.
    vi.mocked(quoteRoute).mockImplementation(
      () => new Promise<never>(() => {}),
    );

    rerender({ origin: ETH_ON_BASE, amount: 5n * 10n ** 17n });

    expect(Object.fromEntries(result.current.statuses)).toEqual({
      'aave-v3:base': 'ok',
      'aave-v3:arb': 'none',
    });

    await waitFor(
      () => {
        expect(vi.mocked(quoteRoute)).toHaveBeenCalledTimes(4);
      },
      { timeout: ROUTE_AMOUNT_DEBOUNCE_MS + 1000 },
    );

    expect(Object.fromEntries(result.current.statuses)).toEqual({
      'aave-v3:base': 'ok',
      'aave-v3:arb': 'none',
    });
    expect(vi.mocked(quoteRoute).mock.calls[3]?.[0].amount).toBe(
      '500000000000000000',
    );
  });

  it('is refreshing while a new amount settles and is checked, then not', async () => {
    closeArbitrum();

    const { result, rerender } = renderChecks({
      origin: ETH_ON_BASE,
      amount: ETH_ON_BASE.amount,
    });

    await waitFor(() => {
      expect(result.current.statuses.size).toBe(2);
    });

    expect(result.current.refreshing).toBe(false);

    rerender({ origin: ETH_ON_BASE, amount: 5n * 10n ** 17n });

    // The last answers stand, but they are the last amount's.
    expect(result.current.statuses.size).toBe(2);
    expect(result.current.refreshing).toBe(true);

    await waitFor(
      () => {
        expect(result.current.refreshing).toBe(false);
      },
      { timeout: ROUTE_AMOUNT_DEBOUNCE_MS + 1000 },
    );
  });

  it('checks a newly held asset at once, with its own amount', async () => {
    closeArbitrum();

    const { result, rerender } = renderChecks({
      origin: ETH_ON_BASE,
      amount: ETH_ON_BASE.amount,
    });

    await waitFor(() => {
      expect(result.current.statuses.size).toBe(2);
    });

    vi.mocked(quoteRoute).mockClear();

    // 0.5 BTC, 8 decimals: never the 1 ETH amount (18 decimals) left over.
    rerender({
      origin: {
        assetId: 'nep141:btc.omft.near',
        symbol: 'BTC',
        chain: 'btc',
        decimals: 8,
        amount: 50_000_000n,
      },
      amount: 50_000_000n,
    });

    await waitFor(() => {
      expect(vi.mocked(quoteRoute)).toHaveBeenCalledTimes(2);
    });

    expect(
      vi
        .mocked(quoteRoute)
        .mock.calls.map(([request]) => [request.originAsset, request.amount]),
    ).toEqual([
      ['nep141:btc.omft.near', '50000000'],
      ['nep141:btc.omft.near', '50000000'],
    ]);
  });

  it('forgets the answers of another held balance', async () => {
    closeArbitrum();

    const { result, rerender } = renderChecks({
      origin: ETH_ON_BASE,
      amount: ETH_ON_BASE.amount,
    });

    await waitFor(() => {
      expect(result.current.statuses.size).toBe(2);
    });

    vi.mocked(quoteRoute).mockImplementation(
      () => new Promise<never>(() => {}),
    );

    rerender({
      origin: { ...ETH_ON_BASE, assetId: 'nep141:eth.omft.near', chain: 'eth' },
      amount: ETH_ON_BASE.amount,
    });

    expect(result.current.statuses.size).toBe(0);
  });
});
