import { IntentsApiError } from '@aurora-is-near/intents-connect';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps, ReactNode } from 'react';

import { quoteRoute } from '@/domains/loan/utils/quoteRoute';
import { createTestQueryClient } from '@/tests/fakeMarkets';

import { useRouteEstimate } from '../useRouteEstimate';

type Props = Parameters<typeof useRouteEstimate>[0];

const PROPS: Props = {
  swapType: 'EXACT_OUTPUT',
  origin: {
    assetId: 'nep141:eth',
    symbol: 'ETH',
    chain: 'arb',
    decimals: 18,
    amount: 10n ** 18n,
  },
  destination: { assetId: 'nep141:usdc' },
  amount: 500n,
  refundTo: '0x00000000000000000000000000000000000000bb',
};

const estimate = (props: Partial<Props> = {}) => {
  const client: ComponentProps<typeof QueryClientProvider>['client'] =
    createTestQueryClient();

  return renderHook((next: Props) => useRouteEstimate(next), {
    initialProps: { ...PROPS, ...props },
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

const QUOTE = {
  quote: {
    amountIn: '11',
    amountInUsd: '1.1',
    amountOut: '22',
    amountOutUsd: '2.2',
  },
} as never;

describe('useRouteEstimate', () => {
  it('reads what an exact output costs, and what an exact input buys', async () => {
    vi.mocked(quoteRoute).mockResolvedValue(QUOTE);

    const cost = estimate();

    expect(cost.result.current).toEqual({ status: 'pending' });

    await waitFor(() =>
      expect(cost.result.current).toEqual({
        status: 'ok',
        amount: 11n,
        usd: 1.1,
      }),
    );

    expect(quoteRoute).toHaveBeenLastCalledWith(
      expect.objectContaining({ swapType: 'EXACT_OUTPUT', amount: '500' }),
    );

    const bought = estimate({ swapType: 'EXACT_INPUT' });

    await waitFor(() =>
      expect(bought.result.current).toEqual({
        status: 'ok',
        amount: 22n,
        usd: 2.2,
      }),
    );

    expect(quoteRoute).toHaveBeenLastCalledWith(
      expect.objectContaining({ swapType: 'EXACT_INPUT', amount: '500' }),
    );
  });

  it('is pending, not unknown, until an amount typed from zero settles', async () => {
    vi.mocked(quoteRoute).mockResolvedValue(QUOTE);

    const { result, rerender } = estimate({ amount: 0n });

    expect(result.current).toEqual({ status: 'unknown' });

    rerender(PROPS);

    expect(result.current).toEqual({ status: 'pending' });

    await waitFor(() => expect(result.current.status).toBe('ok'));
  });

  it('is one to one for the destination itself, without a quote', () => {
    vi.mocked(quoteRoute).mockClear();

    const { result } = estimate({ destination: { assetId: 'nep141:eth' } });

    expect(result.current).toEqual({ status: 'ok', amount: 500n });
    expect(quoteRoute).not.toHaveBeenCalled();
  });

  it('tells no route from a price it could not read', async () => {
    vi.mocked(quoteRoute).mockRejectedValue(
      new IntentsApiError('No liquidity available', 400, {
        message: 'No liquidity available',
      }),
    );

    const none = estimate();

    await waitFor(() =>
      expect(none.result.current).toEqual({ status: 'none' }),
    );

    vi.mocked(quoteRoute).mockRejectedValue(new Error('offline'));

    const unknown = estimate();

    await waitFor(() =>
      expect(unknown.result.current).toEqual({ status: 'unknown' }),
    );
  });

  it('has nothing to price without a token or a wallet', () => {
    expect(estimate({ origin: undefined }).result.current.status).toBe(
      'unknown',
    );
    expect(estimate({ refundTo: undefined }).result.current.status).toBe(
      'unknown',
    );
  });
});
