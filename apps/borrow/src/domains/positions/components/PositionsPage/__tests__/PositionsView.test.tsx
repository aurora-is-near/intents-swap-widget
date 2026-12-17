import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';

import {
  ARB_MARKET,
  EVM_WALLET,
  fakeAsset,
  fakeLoan,
  fakeRepaidLoan,
} from '@/tests/fakePositions';

import { PositionsView } from '../PositionsView';
import type { PositionManagement } from '../../../hooks/usePositionManagement';

const wallet = vi.hoisted(() => ({
  address: undefined as string | undefined,
  isConnected: false,
  connect: () => {},
  disconnect: () => {},
}));

vi.mock('@/domains/wallet/hooks/useWallet', async () =>
  (await import('@/tests/walletMock')).createWalletMock(wallet),
);

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));

vi.mock('@/domains/wallet/hooks/useConnectWallet', () => ({
  useConnectWallet: () => vi.fn(),
}));

const atRisk = fakeLoan({
  ...ARB_MARKET,
  marketName: 'Aave V3',
  health: 1.08,
  ltv: 0.75,
  status: 'at-risk',
  liquidationPrice: { symbol: 'WETH', usd: 2400 },
});

const view = (props: Partial<ComponentProps<typeof PositionsView>> = {}) =>
  render(
    <PositionsView
      partial={false}
      positions={[]}
      refetch={vi.fn()}
      status="success"
      onSelect={vi.fn()}
      {...props}
    />,
  );

beforeEach(() => {
  Object.assign(wallet, { address: EVM_WALLET, isConnected: true });
});

describe('PositionsView', () => {
  it('asks to connect without a wallet', () => {
    Object.assign(wallet, { address: undefined, isConnected: false });
    view({ status: 'idle' });

    expect(
      screen.getByRole('heading', { name: 'Connect your wallet' }),
    ).toBeInTheDocument();
  });

  it('shows placeholders on the first read', () => {
    view({ status: 'pending' });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading your positions',
    );
  });

  it('shows the empty state with no loans', () => {
    view();

    expect(
      screen.getByRole('heading', { name: 'No positions right now' }),
    ).toBeInTheDocument();
  });

  it('announces the result in the same status line that said loading', () => {
    const { rerender } = view({ status: 'pending' });
    const status = screen.getByRole('status');

    rerender(
      <PositionsView
        partial={false}
        positions={[]}
        refetch={vi.fn()}
        status="success"
        onSelect={vi.fn()}
      />,
    );

    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('No positions right now');
  });

  it('shows an error with Retry when nothing could be read', async () => {
    const refetch = vi.fn();

    view({ status: 'error', refetch });

    const alert = screen.getByRole('alert');

    expect(alert).toHaveTextContent('Couldn’t load your positions');

    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }));

    expect(refetch).toHaveBeenCalledOnce();
  });

  it('shows the error, not the empty state, when some reads failed and none loaded', () => {
    view({ partial: true });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Couldn’t load your positions',
    );
  });

  it('keeps the loans read under a warning when some reads failed', () => {
    view({ positions: [fakeLoan()], partial: true });

    expect(
      screen.getByText('Some positions may be missing or out of date'),
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /WETH → USDC/ })).toBeVisible();
  });

  it("shows one loan's figures, with no summary", () => {
    view({ positions: [fakeLoan()] });

    const card = screen.getByRole('region', {
      name: 'WETH → USDC, Aave V3 on Base',
    });

    const figure = (label: string) =>
      within(card).getByText(label).nextElementSibling;

    expect(within(card).getByText('Aave V3 · 4.85% APR')).toBeVisible();
    expect(figure('Collateral')).toHaveTextContent('1 WETH≈ $3,000.00 · Base');
    expect(figure('Debt')).toHaveTextContent('1,200 USDC');
    expect(figure('Health')).toHaveTextContent('2.08');
    expect(figure('Liquidation LTV')).toHaveTextContent('83%');
    expect(figure('Liq. price')).toHaveTextContent('$1,446');
    expect(figure('Borrow APR')).toHaveTextContent('4.85%');
    expect(figure('Interest / year')).toHaveTextContent('$58.20');
    expect(within(card).queryByText('Borrow fee paid')).not.toBeInTheDocument();
    expect(within(card).getByRole('meter')).toHaveAttribute(
      'aria-valuetext',
      '40.0%, liquidated at 83%',
    );
    expect(screen.queryByText(/POSITION/)).not.toBeInTheDocument();
  });

  it('shows "—" for figures the source did not give', () => {
    view({
      positions: [
        fakeLoan({
          ltv: null,
          health: null,
          liquidationLtv: null,
          liquidationPrice: null,
          borrowApr: null,
          interestPerYearUsd: null,
        }),
      ],
    });

    [
      'Health',
      'Liquidation LTV',
      'Liq. price',
      'Borrow APR',
      'Interest / year',
    ].forEach((label) =>
      expect(screen.getByText(label).nextElementSibling).toHaveTextContent('—'),
    );

    // Without an LTV there is no value to give a meter.
    expect(screen.queryByRole('meter')).not.toBeInTheDocument();
    expect(screen.getByText('Unknown')).toBeInTheDocument();
  });

  it('shows no dollar total when a reserve has no price', () => {
    view({
      positions: [
        fakeLoan({ debt: [fakeAsset('XYZ', 1000, null)], debtUsd: 0 }),
      ],
    });

    expect(screen.getByText('Debt').nextElementSibling).toHaveTextContent(
      '1,000 XYZ— · Base',
    );
  });

  it('keeps a liquidation price under $1 readable', () => {
    view({
      positions: [
        fakeLoan({ liquidationPrice: { symbol: 'WETH', usd: 0.004123 } }),
      ],
    });

    expect(screen.getByText('Liq. price').nextElementSibling).toHaveTextContent(
      '$0.00412',
    );
  });

  it('counts the other reserves of a multi-reserve loan', () => {
    view({
      positions: [
        fakeLoan({
          collateral: [
            fakeAsset('WBTC', 0.025, 2500),
            fakeAsset('WETH', 0.5, 1500),
          ],
        }),
      ],
    });

    expect(screen.getByText('Collateral').nextElementSibling).toHaveTextContent(
      '0.025 WBTC+1 more',
    );
  });

  it('warns about an at-risk loan, with its actions disabled', () => {
    view({ positions: [atRisk] });

    const alert = screen.getByRole('alert');

    expect(alert).toHaveTextContent('Close to liquidation');
    expect(alert).toHaveTextContent(
      'Health is 1.08. If WETH falls to $2,400 (7.4% below today), part of your collateral is sold to repay the loan.',
    );
    expect(
      within(alert).getByRole('button', { name: 'Add collateral' }),
    ).toBeDisabled();
    expect(
      within(alert).getByRole('button', { name: 'Repay part' }),
    ).toBeDisabled();
  });

  it('shows a read-only loan by its provider, without actions', () => {
    view({
      positions: [{ ...atRisk, manageable: false, providerName: 'Morpho' }],
    });

    expect(screen.getByText(/^Morpho · /)).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    // No empty Repay panel: Borrow will never manage this loan.
    expect(screen.getByRole('region').parentElement?.children).toHaveLength(1);
  });

  it('puts the empty Repay panel beside a loan Borrow manages', () => {
    view({ positions: [fakeLoan()] });

    const row = screen.getByRole('region').parentElement;

    expect(row?.children).toHaveLength(2);
    expect(row?.lastElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  describe('with Repay and Withdraw', () => {
    const manage = (
      overrides: Partial<PositionManagement> = {},
    ): PositionManagement => ({
      panel: (_position, requests) => (
        <section
          aria-label="Manage position"
          data-add-request={requests.add}
          data-request={requests.repay}
        />
      ),
      repaidCard: () => undefined,
      canRepay: () => true,
      canAddCollateral: () => false,
      withdrawnCard: () => undefined,
      dialogs: null,
      ...overrides,
    });

    it('shows one loan card as the selected loan changes', () => {
      const loans = [
        fakeLoan({ id: 'morpho-blue:base:weth-usdc:0xaa' }),
        fakeLoan({ id: 'aave-v3:arb:0xaa' }),
      ];

      // Keyed as the real panel is: by the loan's id.
      const keyed = manage({
        panel: (position) => (
          <section key={position.id} aria-label="Manage position" />
        ),
      });

      const props = {
        partial: false,
        positions: loans,
        refetch: vi.fn(),
        status: 'success' as const,
        onSelect: vi.fn(),
        manage: keyed,
      };

      const { rerender } = render(
        <PositionsView {...props} selectedId={loans[0]!.id} />,
      );

      [loans[1]!, loans[0]!, loans[1]!].forEach(({ id }) => {
        rerender(<PositionsView {...props} selectedId={id} />);
      });

      expect(screen.getAllByText(/^active loan$/i)).toHaveLength(1);
      expect(
        screen.getAllByRole('region', { name: 'Manage position' }),
      ).toHaveLength(1);
    });

    it('puts the panel beside the loan instead of the placeholder', () => {
      view({ positions: [fakeLoan()], manage: manage() });

      expect(
        screen.getByRole('region', { name: 'Manage position' }),
      ).toBeVisible();
    });

    it('keeps the placeholder while the panel can’t be shown', () => {
      view({
        positions: [fakeLoan()],
        manage: manage({ panel: () => undefined }),
      });

      const row = screen.getByRole('region').parentElement;

      expect(row?.lastElementChild).toHaveAttribute('aria-hidden', 'true');
    });

    it('sends "Repay part" to the panel; Add collateral stays disabled', async () => {
      view({ positions: [atRisk], manage: manage() });

      const alert = screen.getByRole('alert');

      expect(
        within(alert).getByRole('button', { name: 'Add collateral' }),
      ).toBeDisabled();

      await userEvent.click(
        within(alert).getByRole('button', { name: 'Repay part' }),
      );

      expect(
        screen.getByRole('region', { name: 'Manage position' }),
      ).toHaveAttribute('data-request', '1');
    });

    it('sends the banner’s "Add collateral" to the panel when it can add', async () => {
      view({
        positions: [atRisk],
        manage: manage({ canAddCollateral: () => true }),
      });

      await userEvent.click(
        within(screen.getByRole('alert')).getByRole('button', {
          name: 'Add collateral',
        }),
      );

      expect(
        screen.getByRole('region', { name: 'Manage position' }),
      ).toHaveAttribute('data-add-request', '1');
    });

    it('shows "Loan repaid" alone in place of a repaid loan’s card', () => {
      view({
        positions: [fakeRepaidLoan()],
        manage: manage({
          repaidCard: () => <section aria-label="Loan repaid" />,
        }),
      });

      expect(screen.getAllByRole('region')).toHaveLength(1);
      expect(screen.getByRole('region', { name: 'Loan repaid' })).toBeVisible();
    });

    it('shows "Collateral withdrawn" for a loan just closed, above the rest', () => {
      const other = fakeLoan({ ...ARB_MARKET });

      view({
        positions: [other],
        selectedId: 'base:closed:0xaa',
        manage: manage({
          withdrawnCard: (id) =>
            id === 'base:closed:0xaa' ? (
              <section aria-label="Collateral withdrawn" />
            ) : undefined,
        }),
      });

      expect(
        screen.getByRole('region', { name: 'Collateral withdrawn' }),
      ).toBeVisible();
    });
  });

  it('shows a repaid loan in the same card, with no debt and no actions', () => {
    const repaid = fakeRepaidLoan();

    view({ positions: [repaid] });

    const card = screen.getByRole('region', {
      name: `WETH, ${repaid.marketName} on ${repaid.chainLabel}`,
    });

    expect(card).toHaveTextContent('COLLATERAL ONLY');
    expect(
      within(card).getByText('Collateral').nextElementSibling,
    ).toHaveTextContent('0.25 WETH');
    expect(within(card).getByText('Debt').nextElementSibling).toHaveTextContent(
      '—',
    );
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
    expect(card).not.toHaveTextContent('Loan repaid');
  });

  describe('with several loans', () => {
    const loans = [fakeLoan(), atRisk, fakeRepaidLoan({ id: 'repaid' })];

    it('sums them and shows the at-risk one first', () => {
      view({ positions: loans });

      const summary = screen.getByRole('region', { name: '3 POSITIONS' });

      expect(summary).toHaveTextContent(
        'Total debt $2,400 · collateral $6,750',
      );
      expect(
        within(summary)
          .getAllByRole('button')
          .map((card) => card.getAttribute('aria-pressed')),
      ).toEqual(['false', 'true', 'false']);
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('shows the loan the search param names, and picks another', async () => {
      const onSelect = vi.fn();

      view({ positions: loans, selectedId: 'repaid', onSelect });

      expect(screen.getByText('COLLATERAL ONLY')).toBeVisible();

      await userEvent.click(
        screen.getAllByRole('button', { pressed: false })[0] as HTMLElement,
      );

      expect(onSelect).toHaveBeenCalledWith(loans[0]?.id);
    });
  });
});
