import { Card } from '@aurora-is-near/ui-kit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { parseUnits } from 'viem';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManageDialog } from '@/domains/manage/components/ManageDialog/ManageDialog';
import { RepaidCard } from '@/domains/withdraw/components/RepaidCard/RepaidCard';
import { WithdrawnCard } from '@/domains/withdraw/components/WithdrawnCard/WithdrawnCard';
import type { ManageDialogStep } from '@/domains/manage/flow/view';
import type { BorrowReserve } from '@/domains/markets/types';
import type { LoanPosition, PositionAsset } from '@/domains/positions/types';
import type { FundingAsset } from '@/domains/wallet/types';

import { repayDialogContent } from '../RepayDialog/repayDialogContent';
import { RepayPanel } from './RepayPanel';
import type { RepayErrorKind } from '../../utils/classifyRepayError';
import type { RepayFigures } from '../../utils/quote';

/*
 * The Repay tab, its dialog and the Repaid and Withdrawn cards, to compare
 * with the artboards (Web-/Mob-Position, -Repay-*, -Repaid and
 * -WithdrawColl-Done.dc.html) at 1280 and 420px, in both themes. Sample
 * loan: 1 WETH against 1,200 USDC on Aave V3 Base. Prices of tokens other
 * than USDC need the intents API, so they read "—" here.
 */

const asset = (
  symbol: string,
  amount: number,
  usd: number,
  decimals: number,
): PositionAsset => ({
  id: symbol,
  address: symbol.toLowerCase(),
  symbol,
  amount,
  decimals,
  atomic: parseUnits(String(amount), decimals),
  usd,
});

const LOAN: LoanPosition = {
  id: 'base:0xa238dd80c259a72e81d7e4664a9801593f98d1c5:0xaa',
  provider: 'aave-v3',
  providerName: 'Aave',
  network: 'base',
  chainLabel: 'Base',
  marketId: '0xa238dd80c259a72e81d7e4664a9801593f98d1c5',
  marketName: 'Aave V3',
  owner: '0xaa',
  manageable: true,
  collateral: [asset('WETH', 1, 3000, 18)],
  debt: [asset('USDC', 1200, 1200, 6)],
  collateralUsd: 3000,
  debtUsd: 1200,
  ltv: 0.4,
  liquidationLtv: 0.83,
  health: 2.075,
  liquidationPrice: { symbol: 'WETH', usd: 1446 },
  borrowApr: 0.0485,
  interestPerYearUsd: 58.2,
  status: 'active',
};

const DEBT: BorrowReserve = {
  asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  symbol: 'USDC',
  decimals: 6,
  assetId: 'nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near',
  variableBorrowApr: 0.0485,
  availableLiquidity: 10n ** 15n,
  priceBase: 100_000_000n,
};

const ROWS: FundingAsset[] = [
  {
    assetId: DEBT.assetId,
    symbol: 'USDC',
    chain: 'base',
    decimals: 6,
    amount: 8_000_000_000n,
    usdValue: 8000,
  },
  {
    assetId: 'nep141:arb-usdt',
    symbol: 'USDT',
    chain: 'arb',
    decimals: 6,
    amount: 5_000_000_000n,
    usdValue: 5000,
  },
  {
    assetId: 'nep141:eth.omft.near',
    symbol: 'ETH',
    chain: 'eth',
    decimals: 18,
    amount: 2n * 10n ** 18n,
    usdValue: 6000,
  },
];

const FIGURES: RepayFigures = {
  pay: {
    amount: 600_012_000n,
    max: 603_012_060n,
    decimals: 6,
    symbol: 'USDC',
    usd: 600.01,
  },
  applied: { amount: 600_000_000n, usd: 600 },
  debt: 1_200_000_000n,
  target: 600_000_000n,
  full: false,
  conversion: false,
  ltv: 0.2,
  health: 4.15,
};

const CONTEXT = {
  paySymbol: 'USDC',
  debtSymbol: 'USDC',
  marketName: 'Aave V3',
  chainName: 'Base',
};

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

const meta = {
  title: 'Positions/Repay',
  parameters: { layout: 'padded' },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const noop = () => {};

/** Web-Position.dc.html: the Repay tab beside the loan. */
export const Panel: Story = {
  render: () => (
    <QueryClientProvider client={queryClient}>
      <Card className="max-w-130">
        <RepayPanel
          address="0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21"
          borrow={DEBT}
          busy={false}
          connected
          position={LOAN}
          rows={ROWS}
          onConnect={noop}
          onRepay={noop}
        />
      </Card>
    </QueryClientProvider>
  ),
};

const dialog = (
  step: ManageDialogStep<RepayErrorKind>,
  figures: RepayFigures = FIGURES,
) => (
  <ManageDialog
    content={repayDialogContent(figures, CONTEXT)}
    step={step}
    onAction={noop}
    onClose={noop}
    onConfirm={noop}
  />
);

/** Web-Repay-Confirm.dc.html. */
export const Confirm: Story = { render: () => dialog({ kind: 'confirm' }) };

/** Web-Repay-Pending.dc.html. */
export const Pending: Story = {
  render: () =>
    dialog({
      kind: 'pending',
      active: 1,
      note: 'working',
      warning: false,
      closable: false,
    }),
};

/** Web-Repay-Partial-Done.dc.html. */
export const PartialDone: Story = { render: () => dialog({ kind: 'done' }) };

/** The full repay's done: "Withdraw collateral". */
export const FullDone: Story = {
  render: () =>
    dialog(
      { kind: 'done' },
      { ...FIGURES, full: true, ltv: null, health: null },
    ),
};

/** Web-Repay-DebtChanged.dc.html. */
export const DebtChanged: Story = {
  render: () =>
    dialog({
      kind: 'error',
      error: 'debtChanged',
      cause: undefined,
      failedAt: 2,
      action: 'refresh',
    }),
};

/** Web-Repay-NoLiquidity.dc.html. */
export const NoLiquidity: Story = {
  render: () =>
    dialog({
      kind: 'error',
      error: 'conversionLiquidity',
      cause: undefined,
      failedAt: 1,
      action: 'close',
    }),
};

/** Web-Repaid.dc.html. */
export const Repaid: Story = {
  render: () => (
    <RepaidCard
      busy={false}
      canWithdraw
      connected
      position={{
        ...LOAN,
        debt: [],
        debtUsd: 0,
        status: 'repaid',
        health: null,
      }}
      walletFamily="evm"
      onConnect={noop}
      onWithdraw={noop}
    />
  ),
};

/** Web-WithdrawColl-Done.dc.html: the card left once withdrawn. */
export const Withdrawn: Story = {
  render: () => (
    <WithdrawnCard
      amountLabel="1 WETH"
      recipientLabel="your wallet 0x7a3f…9c21"
      onNewLoan={noop}
    />
  ),
};
