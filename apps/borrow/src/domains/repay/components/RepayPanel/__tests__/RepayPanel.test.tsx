import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';

import { quoteRoute } from '@/domains/loan/utils/quoteRoute';
import { createTestQueryClient, usdc } from '@/tests/fakeMarkets';
import { fakeAsset, fakeLoan } from '@/tests/fakePositions';
import type { FundingAsset } from '@/domains/wallet/types';

import { RepayPanel } from '../RepayPanel';

const USDC: FundingAsset = {
  assetId: 'nep141:usdc',
  symbol: 'USDC',
  chain: 'base',
  decimals: 6,
  amount: 5_000_000_000n,
};

const ETH_ARB: FundingAsset = {
  assetId: 'nep141:arb.omft.near',
  symbol: 'ETH',
  chain: 'arb',
  decimals: 18,
  amount: 10n ** 18n,
  usdValue: 3000,
};

const panel = (props: Partial<ComponentProps<typeof RepayPanel>> = {}) => {
  const onRepay = vi.fn();

  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <RepayPanel
        address="0x00000000000000000000000000000000000000bb"
        borrow={usdc()}
        busy={false}
        connected
        position={fakeLoan({ debt: [fakeAsset('USDC', 1200, 1200)] })}
        rows={[ETH_ARB, USDC]}
        onConnect={vi.fn()}
        onRepay={onRepay}
        {...props}
      />
    </QueryClientProvider>,
  );

  return { onRepay };
};

/** The "Repay with" trigger, named by its label and the token it shows. */
const picker = () => screen.getByRole('button', { name: /^Repay with / });

const openPicker = async () => {
  await userEvent.click(picker());

  return within(
    screen.getByRole('dialog', { name: 'Choose token to repay with' }),
  );
};

describe('RepayPanel', () => {
  it('starts in full with the debt token, which needs no conversion', async () => {
    const { onRepay } = panel();

    expect(picker()).toHaveAccessibleName('Repay with USDC Base');
    expect(screen.getByRole('button', { name: 'Full' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('No debt')).toBeVisible();
    expect(screen.queryByText(/Auto-convert/)).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Repay in full · 1,200 USDC' }),
    );

    expect(onRepay).toHaveBeenCalledWith(USDC, 100);
  });

  it('repays a share, with the LTV and health after it', async () => {
    const { onRepay } = panel();

    await userEvent.click(screen.getByRole('button', { name: '50%' }));

    expect(screen.getByText('20.0%')).toBeVisible();

    const repay = await screen.findByRole('button', { name: 'Repay 600 USDC' });

    await userEvent.click(repay);

    expect(onRepay).toHaveBeenCalledWith(USDC, 50);
  });

  it('lists every balance with its chain, the debt token first', async () => {
    panel();

    const list = await openPicker();
    // The token rows: each names its balance's chain; the filter chips don't.
    const rows = list.getAllByRole('button', { name: /^(USDC|ETH) / });

    // Chains only: no All / ETH / BTC row.
    expect(
      list.queryByRole('group', { name: 'Token group' }),
    ).not.toBeInTheDocument();
    expect(list.getByRole('group', { name: 'Chain' })).toBeVisible();
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^USDC.*Base.*5,000/),
      expect.stringMatching(/^ETH.*Arbitrum.*1/),
    ]);
  });

  it('waits for a price when the share leaves 0%', async () => {
    vi.mocked(quoteRoute).mockResolvedValue({
      quote: { amountIn: '200000000000000000', amountInUsd: '606' },
    } as never);

    panel({ rows: [ETH_ARB] });

    screen.getByRole('slider').focus();
    await userEvent.keyboard('{Home}');

    expect(
      screen.getByRole('button', { name: 'Select an amount' }),
    ).toBeDisabled();

    // 0% settles: the estimate has nothing to price.
    await act(
      () =>
        new Promise((resolve) => {
          setTimeout(resolve, 500);
        }),
    );
    await userEvent.click(screen.getByRole('button', { name: '50%' }));

    expect(
      screen.getByRole('button', { name: 'Getting a price…' }),
    ).toBeDisabled();
    expect(
      await screen.findByRole('button', { name: 'Repay 0.2 ETH' }),
    ).toBeEnabled();
  });

  it('prices another token through 1Click', async () => {
    vi.mocked(quoteRoute).mockResolvedValue({
      quote: { amountIn: '400000000000000000', amountInUsd: '1212' },
    } as never);

    panel();

    const list = await openPicker();

    await userEvent.click(list.getByRole('button', { name: /^ETH Arbitrum/ }));

    expect(picker()).toHaveAccessibleName('Repay with ETH Arbitrum');

    expect(screen.getByText('Auto-convert to USDC')).toBeVisible();
    expect(
      await screen.findByRole('button', { name: 'Repay in full · 0.4 ETH' }),
    ).toBeEnabled();
    expect(screen.getByText('~1.0% fee')).toBeVisible();
  });

  it('says when the wallet can’t cover it', async () => {
    panel({ rows: [{ ...USDC, amount: 1_000_000n }] });

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Insufficient USDC' }),
      ).toBeDisabled(),
    );
  });

  it('asks to connect without a wallet', () => {
    panel({ connected: false, rows: [] });

    expect(
      screen.getByRole('button', { name: 'Connect wallet' }),
    ).toBeEnabled();
  });
});
