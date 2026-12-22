import { parseUnits } from 'viem';

import type { LoanPosition, PositionAsset } from '@/domains/positions/types';

import { FAKE_ARB, FAKE_BASE } from './fakeMarkets';

export const INTERMEDIARY = '0x00000000000000000000000000000000000000aa';
export const EVM_WALLET = '0x00000000000000000000000000000000000000bb';

/** Where a fake loan sits: a fake market's chain and id. */
export const BASE_MARKET = { network: FAKE_BASE.chain, marketId: FAKE_BASE.id };
export const ARB_MARKET = { network: FAKE_ARB.chain, marketId: FAKE_ARB.id };

let fakeAssetCount = 0;

/** Decimals of the stablecoins fake loans use; anything else has 18. */
const FAKE_DECIMALS: Record<string, number> = { USDC: 6, USDT: 6 };

/** A reserve with its own id, so no two fake loans share a balance. */
export const fakeAsset = (
  symbol: string,
  amount: number,
  usd: number | null,
  decimals = FAKE_DECIMALS[symbol] ?? 18,
): PositionAsset => {
  fakeAssetCount += 1;

  return {
    id: `${symbol}-${fakeAssetCount}`,
    address: symbol.toLowerCase(),
    symbol,
    amount,
    decimals,
    atomic: parseUnits(String(amount), decimals),
    usd,
  };
};

/** An active loan of `owner` on the fake Base market: 1 WETH against 1,200 USDC. */
export const fakeLoan = (
  overrides: Partial<LoanPosition> = {},
): LoanPosition => {
  const owner = overrides.owner ?? INTERMEDIARY;
  const market = {
    network: overrides.network ?? BASE_MARKET.network,
    marketId: overrides.marketId ?? BASE_MARKET.marketId,
  };

  return {
    id: `${market.marketId}:${owner}`,
    provider: 'fake',
    providerName: 'Aave',
    chainLabel: market.network === 'base' ? 'Base' : 'Arbitrum',
    marketName: 'Aave V3',
    manageable: true,
    collateral: [fakeAsset('WETH', 1, 3000)],
    debt: [fakeAsset('USDC', 1200, 1200)],
    collateralUsd: 3000,
    debtUsd: 1200,
    ltv: 0.4,
    liquidationLtv: 0.83,
    health: 2.075,
    liquidationPrice: { symbol: 'WETH', usd: 1200 / 0.83 },
    borrowApr: 0.0485,
    interestPerYearUsd: 58.2,
    status: 'active',
    ...market,
    ...overrides,
    owner,
  };
};

/** A repaid loan: collateral left, no debt. */
export const fakeRepaidLoan = (
  overrides: Partial<LoanPosition> = {},
): LoanPosition =>
  fakeLoan({
    debt: [],
    debtUsd: 0,
    ltv: 0,
    health: null,
    liquidationPrice: null,
    borrowApr: null,
    interestPerYearUsd: null,
    status: 'repaid',
    collateral: [fakeAsset('WETH', 0.25, 750)],
    collateralUsd: 750,
    ...overrides,
  });

/**
 * Stand-in for whole-app tests, so no test looks up an intermediary over the
 * network: a connected wallet's only owner account is `INTERMEDIARY`.
 *
 * `vi.mock` is hoisted per file, so each test file keeps its own call:
 * `vi.mock('@/domains/positions/hooks/useOwnerAccounts', async () => (await import('@/tests/fakePositions')).createOwnerAccountsMock())`.
 */
export const createOwnerAccountsMock = async () => {
  const { useWallet } = await import('@/domains/wallet/hooks/useWallet');

  return {
    useOwnerAccounts: () => {
      const { address } = useWallet();

      return address
        ? {
            owners: [INTERMEDIARY],
            intermediary: INTERMEDIARY,
            status: 'success' as const,
            refetch: () => {},
          }
        : {
            owners: [],
            intermediary: undefined,
            status: 'idle' as const,
            refetch: () => {},
          };
    },
  };
};
