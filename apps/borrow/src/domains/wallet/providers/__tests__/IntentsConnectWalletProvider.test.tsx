import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { IntentsConnectWalletProvider } from '../IntentsConnectWalletProvider';

const mocks = vi.hoisted(() => ({
  api: { name: 'borrow-api' },
  intentsApi: { name: 'intents-api' },
  wallet: null as object | null,
  providerProps: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/config', () => ({
  ALCHEMY_API_KEY: 'alchemy-key',
  intentsConnectApi: mocks.api,
  intentsApi: mocks.intentsApi,
}));

vi.mock('../../hooks/useWallet', () => ({
  useWallet: () => ({ wallet: mocks.wallet }),
}));

vi.mock('@aurora-is-near/intents-connect/react', () => ({
  IntentsConnectProvider: ({
    children,
    ...props
  }: Record<string, unknown> & { children: ReactNode }) => {
    mocks.providerProps.push(props);

    return children;
  },
}));

describe('IntentsConnectWalletProvider', () => {
  beforeEach(() => {
    mocks.providerProps.length = 0;
  });

  it('passes the app API clients and a null wallet while disconnected', () => {
    mocks.wallet = null;

    render(
      <IntentsConnectWalletProvider>
        <p>app</p>
      </IntentsConnectWalletProvider>,
    );

    expect(screen.getByText('app')).toBeInTheDocument();
    expect(mocks.providerProps.at(-1)).toEqual({
      // Wallet balances are read through Alchemy.
      alchemyApiKey: 'alchemy-key',
      api: mocks.api,
      // The borrow flow cancels a declined signature itself, explaining it.
      autoCancelOnSignatureRejection: false,
      intentsApi: mocks.intentsApi,
      wallet: null,
    });
  });

  it('passes the connected wallet from useWallet', () => {
    const wallet = { family: 'evm', address: '0x7a3f' };

    mocks.wallet = wallet;

    render(
      <IntentsConnectWalletProvider>
        <p>app</p>
      </IntentsConnectWalletProvider>,
    );

    expect(mocks.providerProps.at(-1)?.wallet).toBe(wallet);
  });
});
