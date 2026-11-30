import { describe, expect, it } from 'vitest';

import {
  FAKE_BASE,
  FAKE_POL,
  nativeEth,
  pairSnapshot,
  weth,
} from '@/tests/fakeMarkets';

import { collateralFor } from '../collateral';

const WSTETH = weth({
  asset: '0x0000000000000000000000000000000000000003',
  symbol: 'wstETH',
  assetId: 'nep141:wsteth',
});

const market = pairSnapshot(FAKE_BASE, { collateral: [weth(), WSTETH] });

describe('collateralFor', () => {
  it('supplies an asset the market lists as itself', () => {
    expect(collateralFor('wstETH', market)).toEqual({ reserve: WSTETH });
    expect(collateralFor('WETH', market)).toEqual({ reserve: weth() });
  });

  it('matches the symbol in any case', () => {
    expect(collateralFor('WSTETH', market)).toEqual({ reserve: WSTETH });
  });

  it('supplies native ETH as WETH, with no conversion', () => {
    expect(collateralFor('ETH', market)).toEqual({ reserve: weth() });
  });

  it('gives nothing for an asset the market does not list, never converting it', () => {
    expect(collateralFor('USDC', market)).toBeUndefined();
    expect(collateralFor('SOL', market)).toBeUndefined();
  });

  it('gives nothing for an asset the market cannot take now', () => {
    const capped = pairSnapshot(FAKE_BASE, {
      collateral: [weth(), { ...WSTETH, unavailable: true }],
    });

    expect(collateralFor('wstETH', capped)).toBeUndefined();
    expect(
      collateralFor(
        'ETH',
        pairSnapshot(FAKE_BASE, { collateral: [weth({ unavailable: true })] }),
      ),
    ).toBeUndefined();
  });

  describe('with WETH delivered as native ETH', () => {
    // As the Aave adapter reads it: the WETH reserve, delivered natively.
    const nativeWeth = weth({
      assetId: 'nep141:base.omft.near',
      nativeDelivery: true,
    });

    const native = pairSnapshot(FAKE_BASE, {
      collateral: [nativeWeth, WSTETH],
    });

    it.each(['ETH', 'WETH', 'eth'])(
      'supplies %s as the natively delivered reserve',
      (symbol) => {
        expect(collateralFor(symbol, native)).toEqual({ reserve: nativeWeth });
      },
    );

    it('still supplies another listed asset as itself', () => {
      expect(collateralFor('wstETH', native)).toEqual({ reserve: WSTETH });
    });

    it('supplies a natively delivered reserve listed under its native symbol', () => {
      const eth = nativeEth();
      const bySymbol = pairSnapshot(FAKE_BASE, { collateral: [eth] });

      expect(collateralFor('ETH', bySymbol)).toEqual({ reserve: eth });
      expect(collateralFor('USDC', bySymbol)).toBeUndefined();
    });

    it('gives nothing when the market has no wrapped-native reserve', () => {
      const neither = pairSnapshot(FAKE_BASE, {
        collateral: [{ ...nativeWeth, unavailable: true }, WSTETH],
      });

      expect(collateralFor('USDC', neither)).toBeUndefined();
      expect(collateralFor('ETH', neither)).toBeUndefined();
      expect(
        collateralFor('USDC', pairSnapshot(FAKE_BASE, { collateral: [] })),
      ).toBeUndefined();
    });
  });

  describe('on a market whose native token is not ETH', () => {
    // As the Aave adapter reads Polygon: the wrapped native reserve,
    // delivered natively.
    const wpol = weth({
      asset: '0x0000000000000000000000000000000000000010',
      symbol: 'WPOL',
      assetId: 'nep141:pol.omdep.near',
      nativeDelivery: true,
    });

    const polygon = pairSnapshot(FAKE_POL, { collateral: [weth(), wpol] });
    const polOnly = pairSnapshot(FAKE_POL, { collateral: [wpol] });

    it.each(['POL', 'WPOL', 'pol'])(
      'supplies %s as the natively delivered reserve',
      (symbol) => {
        expect(collateralFor(symbol, polygon)).toEqual({ reserve: wpol });
      },
    );

    it('supplies ETH as WETH there, and not at all without a WETH reserve', () => {
      expect(collateralFor('ETH', polygon)).toEqual({ reserve: weth() });
      expect(collateralFor('ETH', polOnly)).toBeUndefined();
    });
  });
});
