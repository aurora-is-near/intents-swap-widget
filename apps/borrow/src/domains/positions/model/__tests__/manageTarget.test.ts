import { describe, expect, it } from 'vitest';

import {
  createFakeAdapter,
  createFakeSparkAdapter,
  FAKE_ARB,
  FAKE_BASE,
  FAKE_SPARK,
  pairSnapshot,
  usdc,
  weth,
} from '@/tests/fakeMarkets';
import { fakeAsset, fakeLoan, fakeRepaidLoan } from '@/tests/fakePositions';

import { resolveManageTarget } from '../manageTarget';

const WETH = '0x0000000000000000000000000000000000000001';
const USDC = '0x0000000000000000000000000000000000000002';

/** A fake loan whose reserves are the fake snapshots' WETH and USDC. */
const loan = (overrides: Parameters<typeof fakeLoan>[0] = {}) =>
  fakeLoan({
    collateral: [{ ...fakeAsset('WETH', 1, 3000), address: WETH }],
    debt: [{ ...fakeAsset('USDC', 1200, 1200), address: USDC }],
    ...overrides,
  });

const aave = createFakeAdapter();
const spark = createFakeSparkAdapter();
const snapshots = [
  pairSnapshot(FAKE_SPARK),
  pairSnapshot(FAKE_BASE),
  pairSnapshot(FAKE_ARB),
];

describe('resolveManageTarget', () => {
  it('matches the market by chain and protocol, and each reserve by address', () => {
    const target = resolveManageTarget(loan(), snapshots, [spark, aave]);

    expect(target).toMatchObject({
      adapter: aave,
      market: FAKE_BASE,
      collateral: weth(),
      debt: usdc(),
    });
  });

  it('matches addresses in any case', () => {
    const target = resolveManageTarget(
      loan({
        collateral: [
          { ...fakeAsset('WETH', 1, 3000), address: WETH.toUpperCase() },
        ],
      }),
      snapshots,
      [aave],
    );

    expect(target).toBeDefined();
  });

  it('has no debt for a repaid loan', () => {
    const target = resolveManageTarget(
      fakeRepaidLoan({
        collateral: [{ ...fakeAsset('WETH', 0.25, 750), address: WETH }],
      }),
      snapshots,
      [aave],
    );

    expect(target).toBeDefined();
    expect(target?.debt).toBeUndefined();
  });

  it('refuses a read-only loan, or one on a market no adapter reads', () => {
    expect(
      resolveManageTarget(loan({ manageable: false }), snapshots, [aave]),
    ).toBeUndefined();
    expect(
      resolveManageTarget(loan({ network: 'polygon' }), snapshots, [aave]),
    ).toBeUndefined();
  });

  it('refuses a loan with several reserves on a side', () => {
    expect(
      resolveManageTarget(
        loan({
          collateral: [
            { ...fakeAsset('WETH', 1, 3000), address: WETH },
            fakeAsset('cbBTC', 0.01, 900),
          ],
        }),
        snapshots,
        [aave],
      ),
    ).toBeUndefined();
  });

  it('still matches reserves closed to new loans, to repay and withdraw', () => {
    const closed = pairSnapshot(FAKE_BASE, { collateral: [], borrowable: [] });
    const target = resolveManageTarget(
      loan(),
      [{ ...closed, closed: { collateral: [weth()], borrowable: [usdc()] } }],
      [aave],
    );

    expect(target).toMatchObject({
      collateral: weth(),
      debt: usdc(),
      suppliable: false,
      debtAssets: [USDC],
    });
    expect(resolveManageTarget(loan(), snapshots, [aave])?.suppliable).toBe(
      true,
    );
  });

  it('refuses a reserve the market does not list', () => {
    expect(
      resolveManageTarget(
        loan({ debt: [fakeAsset('GHO', 10, 10)] }),
        snapshots,
        [aave],
      ),
    ).toBeUndefined();
  });
});
