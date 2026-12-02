import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';

import { quoteRoute } from '@/domains/loan/utils/quoteRoute';
import { createTestQueryClient, weth } from '@/tests/fakeMarkets';
import { fakeLoan } from '@/tests/fakePositions';
import type { FundingAsset } from '@/domains/wallet/types';

import { AddCollateralPanel } from '../AddCollateralPanel';

const WETH: FundingAsset = {
  assetId: 'nep141:weth',
  symbol: 'WETH',
  chain: 'base',
  decimals: 18,
  contractAddress: '0x0000000000000000000000000000000000000001',
  amount: 2n * 10n ** 18n,
  usdValue: 6000,
};

const USDC_ARB: FundingAsset = {
  assetId: 'nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near',
  symbol: 'USDC',
  chain: 'arb',
  decimals: 6,
  amount: 5_000_000_000n,
  usdValue: 5000,
};

const panel = (
  props: Partial<ComponentProps<typeof AddCollateralPanel>> = {},
) => {
  const onAdd = vi.fn();
  const onConnect = vi.fn();

  const client = createTestQueryClient();
  const ui = (
    overrides: Partial<ComponentProps<typeof AddCollateralPanel>> = {},
  ) => (
    <QueryClientProvider client={client}>
      <AddCollateralPanel
        address="0x00000000000000000000000000000000000000bb"
        busy={false}
        collateral={weth()}
        connected
        // 1 WETH ($3,000) against 1,200 USDC: LTV 40%.
        position={fakeLoan()}
        rows={[USDC_ARB, WETH]}
        onAdd={onAdd}
        onConnect={onConnect}
        {...props}
        {...overrides}
      />
    </QueryClientProvider>
  );

  const { rerender } = render(ui());

  return {
    onAdd,
    onConnect,
    update: (overrides: Parameters<typeof ui>[0]) => rerender(ui(overrides)),
  };
};

const picker = () => screen.getByRole('button', { name: /^Add with / });
const amountField = () => screen.getByRole('textbox', { name: /^Amount of / });

describe('AddCollateralPanel', () => {
  it('starts on the collateral itself, and adds what is typed', async () => {
    const { onAdd } = panel();

    expect(picker()).toHaveAccessibleName('Add with WETH Base');
    expect(
      screen.getByRole('button', { name: 'Enter an amount' }),
    ).toBeDisabled();
    expect(screen.getByText('0 WETH')).toBeVisible();
    expect(screen.getByText('≈ $0 of collateral')).toBeVisible();

    await userEvent.type(amountField(), '1');

    // 2 WETH ($6,000) against $1,200: LTV 20%.
    expect(screen.getByText('20.0%')).toBeVisible();
    expect(screen.queryByText(/Auto-convert/)).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Add WETH collateral' }),
    );

    expect(onAdd).toHaveBeenCalledWith(WETH, 10n ** 18n);
  });

  it('prices another token through 1Click', async () => {
    vi.mocked(quoteRoute).mockResolvedValue({
      quote: { amountOut: '500000000000000000', amountOutUsd: '1500' },
    } as never);

    const { onAdd } = panel();

    await userEvent.click(picker());

    const list = within(
      screen.getByRole('dialog', {
        name: 'Choose token to add collateral with',
      }),
    );

    await userEvent.click(list.getByRole('button', { name: /^USDC Arbitrum/ }));
    await userEvent.type(amountField(), '1500');

    expect(screen.getByText('Auto-convert to WETH')).toBeVisible();

    const add = await screen.findByRole('button', {
      name: 'Add WETH collateral',
    });

    expect(screen.getByText('≈ 0.5 WETH')).toBeVisible();

    await userEvent.click(add);

    expect(onAdd).toHaveBeenCalledWith(USDC_ARB, 1_500_000_000n);
  });

  it('drops the amount when another token takes the first place', async () => {
    const { update } = panel({ rows: [USDC_ARB] });

    await userEvent.type(amountField(), '2');

    expect(amountField()).toHaveValue('2');

    update({ rows: [USDC_ARB, WETH] });

    expect(picker()).toHaveAccessibleName('Add with WETH Base');
    expect(amountField()).toHaveValue('');
  });

  it('says when the wallet can’t cover it', async () => {
    panel();

    await userEvent.type(amountField(), '3');

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Insufficient WETH' }),
      ).toBeDisabled(),
    );
  });

  it('refuses once the collateral’s supply cap is reached', () => {
    panel({ collateral: weth({ unavailableReason: 'cap-reached' }) });

    expect(
      screen.getByRole('button', { name: 'WETH supply cap reached' }),
    ).toBeDisabled();
  });

  it('asks to connect without a wallet', async () => {
    const { onConnect } = panel({ connected: false, rows: [] });

    expect(
      screen.getByText('Connect a wallet to add collateral from it.'),
    ).toBeVisible();

    await userEvent.click(
      screen.getByRole('button', { name: 'Connect wallet' }),
    );

    expect(onConnect).toHaveBeenCalled();
  });
});
