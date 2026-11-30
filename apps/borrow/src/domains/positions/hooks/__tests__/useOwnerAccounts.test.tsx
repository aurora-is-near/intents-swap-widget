import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { createTestQueryClient } from '@/tests/fakeMarkets';

import { useOwnerAccounts } from '../useOwnerAccounts';

const WALLET = 'So1anaWa11etAddress1111111111111111111111111';
const INTERMEDIARY = '0x7A3F5B2E8D1C4A6F9E0B3D7C2A8F1E4B6D0C9C21';

const wallet = vi.hoisted(() => ({
  address: undefined as string | undefined,
  isConnected: false,
  family: 'sol' as const,
  connect: vi.fn(),
  disconnect: vi.fn(),
}));

const getIntermediary = vi.hoisted(() => vi.fn());

vi.mock('@/domains/wallet/hooks/useWallet', async () =>
  (await import('@/tests/walletMock')).createWalletMock(wallet),
);

vi.mock('@aurora-is-near/intents-connect/react', () => ({
  useIntentsConnect: () => ({ api: { getIntermediary } }),
}));

const renderOwners = (client = createTestQueryClient()) =>
  renderHook(() => useOwnerAccounts(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

afterEach(() => {
  window.history.replaceState(null, '', '/');
  window.sessionStorage.clear();
  wallet.address = undefined;
  getIntermediary.mockReset();
  vi.restoreAllMocks();
});

describe('useOwnerAccounts', () => {
  it('logs the Intents Connect intermediary with ?debug=true', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});

    window.history.replaceState(null, '', '/positions?debug=true');
    wallet.address = WALLET;
    getIntermediary.mockResolvedValue({
      originAccount: WALLET,
      originType: 'solana',
      evm: INTERMEDIARY,
      solana: 'IntermediarySo1ana111111111111111111111111',
    });

    const { result } = renderOwners();

    await waitFor(() => {
      expect(result.current.intermediary).toBe(INTERMEDIARY.toLowerCase());
    });

    expect(info).toHaveBeenCalledWith(
      '[Borrow debug] Intents Connect intermediary',
      {
        wallet: WALLET,
        family: 'sol',
        evm: INTERMEDIARY,
        solana: 'IntermediarySo1ana111111111111111111111111',
        originAccount: WALLET,
        originType: 'solana',
      },
    );
  });

  it('logs nothing without the flag', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});

    window.sessionStorage.clear();
    wallet.address = WALLET;
    getIntermediary.mockResolvedValue({
      originAccount: WALLET,
      originType: 'solana',
      evm: INTERMEDIARY,
      solana: null,
    });

    const { result } = renderOwners();

    await waitFor(() => {
      expect(result.current.status).toBe('success');
    });

    expect(info).not.toHaveBeenCalled();
  });

  it('logs a cached lookup once debug is turned on, once per wallet', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const client = createTestQueryClient();
    const other = '0x1111111111111111111111111111111111111111';

    window.sessionStorage.clear();
    wallet.address = 'AnotherSo1anaWa11et11111111111111111111111';
    getIntermediary.mockResolvedValue({
      originAccount: wallet.address,
      originType: 'solana',
      evm: other,
      solana: null,
    });

    const first = renderOwners(client);

    await waitFor(() => {
      expect(first.result.current.status).toBe('success');
    });

    expect(info).not.toHaveBeenCalled();

    // Debug turned on after the lookup: the next screen to mount logs it,
    // from the cache, and only once.
    window.history.replaceState(null, '', '/positions?debug=true');
    renderOwners(client);
    renderOwners(client);

    await waitFor(() => {
      expect(info).toHaveBeenCalledTimes(1);
    });

    expect(getIntermediary).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith(
      '[Borrow debug] Intents Connect intermediary',
      expect.objectContaining({ wallet: wallet.address, evm: other }),
    );
  });
});
