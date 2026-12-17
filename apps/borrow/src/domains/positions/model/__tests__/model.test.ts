import { parseUnits } from 'viem';
import { describe, expect, it } from 'vitest';
import type { Address } from 'viem';

import * as fake from '@/tests/fakeMarkets';
import type { MarketUserPosition } from '@/domains/markets/types';

import { liquidationPriceOf } from '../liquidationPrice';
import { largestReserve } from '../reserves';
import { AT_RISK_HEALTH, loanStatus } from '../status';
import {
  DUST_COLLATERAL_USD,
  positionAssetsOf,
  toLoanPosition,
} from '../toLoanPosition';
import { positionsTotals } from '../totals';
import type { LoanPosition, PositionAsset } from '../../types';

const asset = (
  symbol: string,
  amount: number,
  usd: number | null,
  id = symbol,
): PositionAsset => ({
  id,
  address: symbol.toLowerCase(),
  symbol,
  amount,
  decimals: 18,
  atomic: parseUnits(String(amount), 18),
  usd,
});

const loan = (overrides: Partial<LoanPosition> = {}): LoanPosition => ({
  id: 'base:0xpool:0xowner',
  provider: 'aave-v3',
  providerName: 'Aave',
  network: 'base',
  chainLabel: 'Base',
  marketId: '0xpool',
  marketName: 'Aave V3 Base',
  owner: '0xowner',
  manageable: true,
  collateral: [asset('WETH', 1, 3000)],
  debt: [asset('USDC', 1000, 1000)],
  collateralUsd: 3000,
  debtUsd: 1000,
  ltv: 1 / 3,
  liquidationLtv: null,
  health: 2.4,
  liquidationPrice: null,
  borrowApr: null,
  interestPerYearUsd: null,
  status: 'active',
  ...overrides,
});

describe('loanStatus', () => {
  const weth = [asset('WETH', 1, 3000)];
  const usdc = [asset('USDC', 1000, 1000)];

  it('is repaid with collateral and no debt', () => {
    expect(loanStatus({ debt: [], collateral: weth, health: null })).toBe(
      'repaid',
    );
  });

  it('is repaid by its reserves, not their prices', () => {
    // Unpriced debt is still debt; unpriced collateral is still collateral.
    expect(
      loanStatus({
        debt: [asset('USDC', 1000, null)],
        collateral: weth,
        health: null,
      }),
    ).toBe('active');
    expect(
      loanStatus({
        debt: [],
        collateral: [asset('XYZ', 1, null)],
        health: null,
      }),
    ).toBe('repaid');
  });

  it('is at risk below the threshold, active at it', () => {
    const at = (health: number) =>
      loanStatus({ debt: usdc, collateral: weth, health });

    expect(at(AT_RISK_HEALTH - 0.01)).toBe('at-risk');
    expect(at(AT_RISK_HEALTH)).toBe('active');
  });

  it('is active, not at risk, when health is unknown', () => {
    expect(loanStatus({ debt: usdc, collateral: weth, health: null })).toBe(
      'active',
    );
  });
});

describe('liquidationPriceOf', () => {
  it('is debt over amount times the liquidation LTV', () => {
    expect(
      liquidationPriceOf({
        collateral: [asset('WETH', 2, 6000)],
        debtUsd: 3000,
        liquidationLtv: 0.75,
      }),
    ).toEqual({ symbol: 'WETH', usd: 2000 });
  });

  it.each([
    [
      'several collateral reserves',
      [asset('A', 1, 1), asset('B', 1, 1)],
      1,
      0.8,
    ],
    ['no debt', [asset('A', 1, 1)], 0, 0.8],
    ['an unknown threshold', [asset('A', 1, 1)], 1, null],
  ] as const)('is null with %s', (_, collateral, debtUsd, liquidationLtv) => {
    expect(
      liquidationPriceOf({ collateral, debtUsd, liquidationLtv }),
    ).toBeNull();
  });
});

const CBBTC = '0x0000000000000000000000000000000000000004' as Address;

/** WETH ($3,000, liquidation 81%) and cbBTC ($60,000, 86%) against USDC. */
const snapshot = fake.pairSnapshot(fake.FAKE_BASE, {
  collateral: [
    fake.weth(),
    fake.weth({
      asset: CBBTC,
      symbol: 'cbBTC',
      decimals: 8,
      liquidationLtvBps: 8600,
      priceBase: 60_000n * fake.USD,
    }),
  ],
  borrowable: [fake.usdc()],
});

const read = (
  balances: Record<string, { supplied?: bigint; variableDebt?: bigint }>,
): MarketUserPosition => ({
  blockNumber: 1n,
  reserves: positionAssetsOf(snapshot).map((reserve) => ({
    asset: reserve,
    supplied: balances[reserve]?.supplied ?? 0n,
    variableDebt: balances[reserve]?.variableDebt ?? 0n,
  })),
});

describe('toLoanPosition', () => {
  it('prices each reserve and weights thresholds by collateral value', () => {
    const opened = toLoanPosition(
      snapshot,
      '0xOWNER',
      read({
        [fake.weth().asset]: { supplied: 10n ** 18n },
        [CBBTC]: { supplied: 5_000_000n },
        [fake.usdc().asset]: { variableDebt: 3_300_000_000n },
      }),
    );

    // $3,000 at 81% and $3,000 at 86%.
    expect(opened).toMatchObject({
      id: `${fake.FAKE_BASE.id}:0xowner`,
      owner: '0xowner',
      marketName: 'Aave',
      collateralUsd: 6000,
      debtUsd: 3300,
      ltv: 0.55,
      borrowApr: 0.0485,
      status: 'active',
      // Two collateral reserves: no single price liquidates it.
      liquidationPrice: null,
    });
    expect(opened?.liquidationLtv).toBeCloseTo(0.835);
    expect(opened?.health).toBeCloseTo((6000 * 0.835) / 3300);
    expect(opened?.collateral.map(({ symbol }) => symbol)).toEqual([
      'WETH',
      'cbBTC',
    ]);
  });

  it('is null with nothing held, or only dust and no debt', () => {
    expect(toLoanPosition(snapshot, '0xowner', read({}))).toBeNull();
    // 1 wei of WETH: far below a cent.
    expect(
      toLoanPosition(
        snapshot,
        '0xowner',
        read({ [fake.weth().asset]: { supplied: 1n } }),
      ),
    ).toBeNull();
    expect(DUST_COLLATERAL_USD).toBeGreaterThan(0);
  });
});

describe('largestReserve', () => {
  it('is the largest by value with the count of the others', () => {
    expect(
      largestReserve([
        asset('A', 1, 10),
        asset('B', 1, 30),
        asset('C', 1, null),
      ]),
    ).toEqual({ asset: asset('B', 1, 30), more: 2 });
    expect(largestReserve([])).toBeUndefined();
  });
});

describe('positionsTotals', () => {
  it('sums debt and collateral and counts repaid loans', () => {
    expect(
      positionsTotals([
        loan(),
        loan({
          debt: [],
          collateral: [asset('WETH', 0.1, 500, 'weth-2')],
          status: 'repaid',
        }),
      ]),
    ).toEqual({ count: 2, debtUsd: 1000, collateralUsd: 3500 });
  });

  it('counts a balance listed in two markets once', () => {
    const shared = asset('WETH', 1, 3000, 'shared');

    expect(
      positionsTotals([
        loan({ collateral: [shared] }),
        loan({ id: 'other', collateral: [shared], debt: [] }),
      ]),
    ).toEqual({ count: 2, debtUsd: 1000, collateralUsd: 3000 });
  });

  it('keeps the priced copy of a shared balance, whatever the order', () => {
    const priced = asset('WETH', 1, 3000, 'shared');
    const unpriced = asset('WETH', 1, null, 'shared');

    expect(
      positionsTotals([
        loan({ collateral: [priced] }),
        loan({ id: 'other', collateral: [unpriced], debt: [] }),
      ]).collateralUsd,
    ).toBe(3000);
    expect(
      positionsTotals([
        loan({ collateral: [unpriced] }),
        loan({ id: 'other', collateral: [priced], debt: [] }),
      ]).collateralUsd,
    ).toBe(3000);
  });

  it('has no total when a balance has no price', () => {
    expect(
      positionsTotals([loan({ debt: [asset('USDC', 1000, null)] })]),
    ).toMatchObject({ debtUsd: null, collateralUsd: 3000 });
  });
});
