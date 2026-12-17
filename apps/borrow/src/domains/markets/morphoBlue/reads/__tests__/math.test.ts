import { describe, expect, it } from 'vitest';

import {
  accrueInterest,
  aprOf,
  borrowSharesToAssets,
  bpsOf,
  currentBorrowRate,
  WAD,
} from '../math';
import type { MarketTotals } from '../math';

const YEAR = 365n * 24n * 60n * 60n;

const totals: MarketTotals = {
  totalSupplyAssets: 1_000_000_000n,
  totalSupplyShares: 1_000_000_000_000_000n,
  totalBorrowAssets: 800_000_000n,
  totalBorrowShares: 800_000_000_000_000n,
  lastUpdate: 1_000n,
};

/** 5% a year, per second. */
const FIVE_PCT = (5n * WAD) / 100n / YEAR;

describe('Morpho Blue maths', () => {
  it('values borrow shares as Morpho does, rounded up', () => {
    expect(borrowSharesToAssets(100_000_000_000_000n, totals)).toBe(
      100_000_000n,
    );
    // One share is worth less than one unit; repay rounds it up to one.
    expect(borrowSharesToAssets(1n, totals)).toBe(1n);
    expect(borrowSharesToAssets(0n, totals)).toBe(0n);
  });

  it('accrues interest since the last update, compounded as Morpho does', () => {
    const accrued = accrueInterest(totals, FIVE_PCT, 1_000n + YEAR);
    const interest = accrued.totalBorrowAssets - totals.totalBorrowAssets;

    // e^0.05 − 1 ≈ 5.127%, to three Taylor terms.
    expect(Number(interest) / 800_000_000).toBeCloseTo(0.05127, 4);
    expect(accrued.totalSupplyAssets - totals.totalSupplyAssets).toBe(interest);
    expect(accrued.totalBorrowShares).toBe(totals.totalBorrowShares);
    expect(accrued.lastUpdate).toBe(1_000n + YEAR);
  });

  it('accrues nothing at the last update, or with nothing borrowed', () => {
    expect(accrueInterest(totals, FIVE_PCT, 1_000n)).toBe(totals);
    expect(
      accrueInterest({ ...totals, totalBorrowAssets: 0n }, FIVE_PCT, 5_000n)
        .totalBorrowAssets,
    ).toBe(0n);
  });

  it('turns a per-second rate into an APR, and an LLTV into basis points', () => {
    expect(aprOf(FIVE_PCT)).toBeCloseTo(0.05, 5);
    expect(bpsOf(860_000_000_000_000_000n)).toBe(8_600);
  });
});

describe('currentBorrowRate', () => {
  /** 4% a year, per second: the IRM's initial rate at target. */
  const AT_TARGET = (4n * WAD) / 100n / YEAR;
  const at = (utilizationPct: bigint) => ({
    totalSupplyAssets: 100n * 10n ** 6n,
    totalBorrowAssets: utilizationPct * 10n ** 6n,
    lastUpdate: 1_000n,
  });

  it('is the rate at target at 90% utilization, with no time elapsed', () => {
    expect(aprOf(currentBorrowRate(at(90n), AT_TARGET, 1_000n))).toBeCloseTo(
      0.04,
      5,
    );
  });

  it('follows the curve: a quarter at none borrowed, four times at all', () => {
    expect(aprOf(currentBorrowRate(at(0n), AT_TARGET, 1_000n))).toBeCloseTo(
      0.01,
      5,
    );
    expect(aprOf(currentBorrowRate(at(100n), AT_TARGET, 1_000n))).toBeCloseTo(
      0.16,
      5,
    );
  });

  it('adapts the rate at target over the time since the last interaction', () => {
    const DAY = 24n * 60n * 60n;
    // At full utilization the rate at target grows by e^(50/365) a day.
    const after = currentBorrowRate(at(100n), AT_TARGET, 1_000n + DAY);

    expect(aprOf(after)).toBeCloseTo(0.16 * Math.exp(50 / 365), 4);
  });

  it('starts an untouched market at the initial rate at target', () => {
    expect(aprOf(currentBorrowRate(at(90n), 0n, 1_000n))).toBeCloseTo(0.04, 5);
  });
});
