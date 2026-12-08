import { createElement } from 'react';
import type { PropsWithChildren } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { WalletAddresses } from '@/types/config';

import { ALCHEMY_BALANCES_QUERY, useAlchemyFailed } from './status';

const WALLETS: WalletAddresses = { default: '0xabc' };
const OTHER: WalletAddresses = { default: '0xdef' };
const KEY = [ALCHEMY_BALANCES_QUERY, WALLETS, ['eth']];

const setup = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const wrapper = ({ children }: PropsWithChildren) =>
    createElement(QueryClientProvider, { client }, children);

  return { client, wrapper };
};

const fail = (client: QueryClient) =>
  client
    .fetchQuery({
      queryKey: KEY,
      queryFn: () => Promise.reject(new Error('429')),
    })
    .catch(() => undefined);

describe('useAlchemyFailed', () => {
  it('is false without a failed query', () => {
    const { wrapper } = setup();

    const { result } = renderHook(() => useAlchemyFailed(WALLETS), {
      wrapper,
    });

    expect(result.current).toBe(false);
  });

  it('is true while these wallets’ query is in error, and clears once it answers', async () => {
    const { client, wrapper } = setup();

    const { result } = renderHook(() => useAlchemyFailed(WALLETS), {
      wrapper,
    });

    await act(() => fail(client));

    expect(result.current).toBe(true);

    act(() => {
      client.setQueryData(KEY, { pages: [], pageParams: [] });
    });

    await waitFor(() => expect(result.current).toBe(false));
  });

  it('judges other wallets by their own query', async () => {
    const { client, wrapper } = setup();

    await fail(client);

    const { result } = renderHook(() => useAlchemyFailed(OTHER), {
      wrapper,
    });

    expect(result.current).toBe(false);
  });
});
