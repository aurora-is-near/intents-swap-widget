import { Card } from '@aurora-is-near/ui-kit';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { parseUnits } from 'viem';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ManageDialog } from '@/domains/manage/components/ManageDialog/ManageDialog';
import type { ManageDialogStep } from '@/domains/manage/flow/view';
import type { CollateralReserve } from '@/domains/markets/types';
import type { LoanPosition, PositionAsset } from '@/domains/positions/types';
import type { FundingAsset } from '@/domains/wallet/types';

import { addCollateralDialogContent } from '../AddCollateralDialog/addCollateralDialogContent';
import { AddCollateralPanel } from './AddCollateralPanel';
import type { AddCollateralErrorKind } from '../../utils/classifyAddCollateralError';
import type { AddCollateralFigures } from '../../utils/quote';

/*
 * The Add collateral tab and its dialog, at 1280 and 420px, in both themes.
 * Sample loan: 1 ETH against 1,200 USDC on Aave V3 Base. Prices of tokens
 * other than the collateral need the intents API, so they read "—" here.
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
  collateral: [asset('ETH', 1, 3000, 18)],
  debt: [asset('USDC', 1200, 1200, 6)],
  collateralUsd: 3000,
  debtUsd: 1200,
  ltv: 0.4,
  liquidationLtv: 0.83,
  health: 2.075,
  liquidationPrice: { symbol: 'ETH', usd: 1446 },
  borrowApr: 0.0485,
  interestPerYearUsd: 58.2,
  status: 'at-risk',
};

const COLLATERAL: CollateralReserve = {
  asset: '0x4200000000000000000000000000000000000006',
  symbol: 'ETH',
  decimals: 18,
  assetId: 'nep141:base.omft.near',
  maxLtvBps: 8000,
  liquidationLtvBps: 8300,
  priceBase: 300_000_000_000n,
  nativeDelivery: true,
};

const ROWS: FundingAsset[] = [
  {
    assetId: COLLATERAL.assetId,
    symbol: 'ETH',
    chain: 'base',
    decimals: 18,
    amount: 2n * 10n ** 18n,
    usdValue: 6000,
  },
  {
    assetId: 'nep141:arb-usdt',
    symbol: 'USDT',
    chain: 'arb',
    decimals: 6,
    amount: 5_000_000_000n,
    usdValue: 5000,
  },
];

const FIGURES: AddCollateralFigures = {
  pay: { amount: 5n * 10n ** 17n, decimals: 18, symbol: 'ETH', usd: 1500 },
  added: { amount: 495n * 10n ** 15n, decimals: 18, symbol: 'ETH', usd: 1485 },
  conversion: false,
  ltv: 1200 / 4485,
  health: 0.83 / (1200 / 4485),
};

const CONTEXT = {
  paySymbol: 'ETH',
  collateralSymbol: 'ETH',
  marketName: 'Aave V3',
  chainName: 'Base',
};

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

const meta = {
  title: 'Positions/Add collateral',
  parameters: { layout: 'padded' },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const noop = () => {};

const panel = (
  props: Partial<Parameters<typeof AddCollateralPanel>[0]> = {},
) => (
  <QueryClientProvider client={queryClient}>
    <Card className="max-w-130">
      <AddCollateralPanel
        address="0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21"
        busy={false}
        collateral={COLLATERAL}
        connected
        position={LOAN}
        rows={ROWS}
        onAdd={noop}
        onConnect={noop}
        {...props}
      />
    </Card>
  </QueryClientProvider>
);

/** The tab beside the loan, on the collateral itself. */
export const Panel: Story = { render: () => panel() };

/** No balance can pay. */
export const NoToken: Story = { render: () => panel({ rows: [] }) };

/** Not connected. */
export const Disconnected: Story = {
  render: () => panel({ connected: false, rows: [] }),
};

/** The collateral's supply cap is reached. */
export const CapReached: Story = {
  render: () =>
    panel({ collateral: { ...COLLATERAL, unavailableReason: 'cap-reached' } }),
};

/** Priced and being read before its dialog opens. */
export const Busy: Story = { render: () => panel({ busy: true }) };

const dialog = (step: ManageDialogStep<AddCollateralErrorKind>) => (
  <ManageDialog
    content={addCollateralDialogContent(FIGURES, CONTEXT)}
    step={step}
    onAction={noop}
    onClose={noop}
    onConfirm={noop}
  />
);

export const Confirm: Story = { render: () => dialog({ kind: 'confirm' }) };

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

export const Done: Story = { render: () => dialog({ kind: 'done' }) };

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
