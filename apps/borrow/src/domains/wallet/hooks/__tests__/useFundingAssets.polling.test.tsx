/**
 * Polling through the real Intents Connect provider: only the network (the
 * Base RPC, the intents and Intents Connect APIs) and the interval timer are
 * faked, so these cover the SDK's interval, cleanup and single-flight
 * behaviour as `useFundingAssets` configures it.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntentsConnectProvider } from '@aurora-is-near/intents-connect/react';
import type { ReactNode } from 'react';
import type {
  IntentsApi,
  IntentsConnectApi,
  WalletConnector,
} from '@aurora-is-near/intents-connect';

import {
  useFundingAssets,
  WALLET_BALANCES_REFRESH_MS,
} from '../useFundingAssets';

const RPC_URL = 'https://base.test';
const FIRST = '0x0000000000000000000000000000000000000001';
const SECOND = '0x0000000000000000000000000000000000000002';

const ETH = {
  assetId: 'nep141:base.omft.near',
  symbol: 'ETH',
  blockchain: 'base',
  decimals: 18,
  price: 3000,
};

/** A balance read the test answers when it chooses. */
type Read = {
  address: string;
  answer: (wei: bigint) => void;
};

let reads: Read[] = [];

const rpcResponse = (body: unknown) => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify(body),
  json: async () => body,
});

/**
 * Answers the Base RPC's balance reads only when the test calls `answer`, so
 * a read can be held in flight. Each read is recorded with the address it
 * asks about.
 */
const stubRpc = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: { body: string }) => {
      if (!String(url).startsWith(RPC_URL)) {
        return Promise.reject(new Error(`unexpected fetch ${String(url)}`));
      }

      const body = JSON.parse(init.body) as
        | { id: number; params?: unknown[] }
        | { id: number; params?: unknown[] }[];

      const calls = Array.isArray(body) ? body : [body];
      const address =
        JSON.stringify(calls)
          .match(/0x0{39}[12]/i)?.[0]
          ?.toLowerCase() ?? '';

      return new Promise((resolve) => {
        reads.push({
          address,
          answer: (wei) => {
            const hex = `0x${wei.toString(16)}`;
            const results = calls.map(({ id }) => ({
              jsonrpc: '2.0',
              id,
              result: hex,
            }));

            resolve(rpcResponse(Array.isArray(body) ? results : results[0]));
          },
        });
      });
    }),
  );

// Only the token list and the supported tokens are read here.
const intentsApi = (): IntentsApi => ({
  apiKey: 'key',
  baseUrl: 'https://intents.test',
  nearRpcUrl: 'https://intents.test/rpc/key',
  getTokens: vi.fn(async () => ({ tokens: [ETH], asset_stats: [] })),
  getIntentsAccountBalances: vi.fn(),
  authenticate: vi.fn(),
  refreshAccessToken: vi.fn(),
  getConfidentialBalances: vi.fn(),
  getQuote: vi.fn(),
  generateIntent: vi.fn(),
  submitIntent: vi.fn(),
  getSwapStatus: vi.fn(),
});

const connectApi = (): IntentsConnectApi => ({
  getIntermediary: vi.fn(),
  createExecution: vi.fn(),
  createStepsExecution: vi.fn(),
  // Which tokens can fund a loan does not matter to polling.
  listSupportedTokens: vi.fn(async () => ({})),
  submitSignature: vi.fn(),
  recordDeposit: vi.fn(),
  listExecutions: vi.fn().mockResolvedValue([]),
  deleteExecution: vi.fn(),
});

const wallet = (address: string): WalletConnector => ({
  id: 'evm',
  name: 'Test',
  chains: ['base'],
  signingStandard: 'erc191',
  connect: vi.fn(),
  disconnect: vi.fn(),
  getAddress: () => address,
  getProviders: () => ({}),
});

/**
 * Renders the hook inside the provider. The wrapper takes no props of its
 * own, so `connect` swaps the provider's wallet (`null` disconnects) and
 * renders again.
 */
const render = (initial: WalletConnector | null) => {
  const api = connectApi();
  const intents = intentsApi();
  let current = initial;

  const rendered = renderHook(() => useFundingAssets(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <IntentsConnectProvider
        api={api}
        intentsApi={intents}
        rpcs={{ base: [RPC_URL] }}
        wallet={current}>
        {children}
      </IntentsConnectProvider>
    ),
  });

  const connect = (next: WalletConnector | null) => {
    current = next;
    rendered.rerender();
  };

  return { ...rendered, connect };
};

/** Answers every read still in flight with `wei`. */
const answerAll = async (wei: bigint) => {
  await act(async () => {
    reads.splice(0).forEach((read) => read.answer(wei));
  });
};

const tick = async () => {
  await act(async () => {
    vi.advanceTimersByTime(WALLET_BALANCES_REFRESH_MS);
  });
};

/**
 * Testing Library's `waitFor` polls on `setInterval`, which is faked here;
 * Vitest's own runs on the real timers. Wrapped in `act` so the state
 * updates it waits for are flushed.
 */
const waitFor = (assertion: () => void) => act(() => vi.waitFor(assertion));

const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  reads = [];
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  stubRpc();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'hidden');
});

describe('useFundingAssets polling', () => {
  it('reads the balances again every interval, silently', async () => {
    const { result } = render(wallet(FIRST));

    await waitFor(() => expect(reads).toHaveLength(1));
    await answerAll(10n ** 18n);
    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(result.current.rows[0]?.amount).toBe(10n ** 18n);

    await tick();
    await waitFor(() => expect(reads).toHaveLength(1));

    // The refresh is in flight: still ready, with the last balances.
    expect(result.current.status).toBe('ready');
    expect(result.current.rows[0]?.amount).toBe(10n ** 18n);

    await answerAll(2n * 10n ** 18n);

    await waitFor(() =>
      expect(result.current.rows[0]?.amount).toBe(2n * 10n ** 18n),
    );
  });

  it('keeps one read in flight at a time', async () => {
    render(wallet(FIRST));

    await waitFor(() => expect(reads).toHaveLength(1));

    // Two ticks and a return to the tab while the first read hangs.
    await tick();
    await tick();
    act(() => setHidden(false));

    expect(reads).toHaveLength(1);
  });

  it('stops polling after unmount', async () => {
    const { unmount } = render(wallet(FIRST));

    await waitFor(() => expect(reads).toHaveLength(1));
    await answerAll(1n);

    unmount();
    await tick();
    act(() => setHidden(false));

    expect(reads).toHaveLength(0);
  });

  it('does not poll while disconnected, and stops on disconnect', async () => {
    const { connect, result } = render(null);

    await tick();

    expect(reads).toHaveLength(0);
    expect(result.current.status).toBe('idle');

    connect(wallet(FIRST));
    await waitFor(() => expect(reads).toHaveLength(1));
    await answerAll(1n);

    connect(null);
    await tick();

    expect(reads).toHaveLength(0);
    expect(result.current.status).toBe('idle');
  });

  it('pauses while the tab is hidden and reads once on return', async () => {
    render(wallet(FIRST));

    await waitFor(() => expect(reads).toHaveLength(1));
    await answerAll(1n);

    act(() => setHidden(true));
    await tick();
    await tick();

    expect(reads).toHaveLength(0);

    act(() => setHidden(false));
    await waitFor(() => expect(reads).toHaveLength(1));
  });

  it('drops a response for the previous wallet', async () => {
    const { connect, result } = render(wallet(FIRST));

    await waitFor(() => expect(reads).toHaveLength(1));
    await answerAll(10n ** 18n);
    await waitFor(() => expect(result.current.status).toBe('ready'));

    // A refresh for the first wallet is in flight when the wallet changes.
    await tick();
    await waitFor(() => expect(reads).toHaveLength(1));

    connect(wallet(SECOND));
    await waitFor(() => expect(reads).toHaveLength(2));

    expect(result.current.status).toBe('loading');
    expect(result.current.rows).toEqual([]);

    const [old, current] = reads.splice(0);

    await act(async () => old?.answer(5n * 10n ** 18n));

    expect(result.current.status).toBe('loading');
    expect(result.current.rows).toEqual([]);

    await act(async () => current?.answer(3n * 10n ** 18n));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(result.current.rows[0]?.amount).toBe(3n * 10n ** 18n);

    // The new wallet is polled on the same interval.
    await tick();
    await waitFor(() => expect(reads).toHaveLength(1));

    expect(reads[0]?.address).toBe(SECOND);
  });

  it("shows an earlier wallet's cached balances, silently, on return", async () => {
    const { connect, result } = render(wallet(FIRST));

    await waitFor(() => expect(reads).toHaveLength(1));
    await answerAll(10n ** 18n);
    await waitFor(() => expect(result.current.status).toBe('ready'));

    connect(wallet(SECOND));
    await waitFor(() => expect(reads).toHaveLength(1));
    await answerAll(3n * 10n ** 18n);
    await waitFor(() =>
      expect(result.current.rows[0]?.amount).toBe(3n * 10n ** 18n),
    );

    // The SDK keeps one cached read per wallet: back on the first wallet,
    // its last balances show at once while they are read again.
    connect(wallet(FIRST));
    await waitFor(() => expect(reads).toHaveLength(1));

    expect(reads[0]?.address).toBe(FIRST);
    expect(result.current.status).toBe('ready');
    expect(result.current.rows[0]?.amount).toBe(10n ** 18n);

    await answerAll(2n * 10n ** 18n);
    await waitFor(() =>
      expect(result.current.rows[0]?.amount).toBe(2n * 10n ** 18n),
    );

    expect(result.current.status).toBe('ready');
  });
});
