import { describe, expect, it } from 'vitest';

import { FAKE_BASE, pairSnapshot } from '@/tests/fakeMarkets';
import type { FundingAsset } from '@/domains/wallet/types';

import {
  pickFunding,
  rescale,
  supplyFunding,
  supplyIn,
  toAtomic,
} from '../funding';
import type { ReserveAsset } from '../reserveAssets';

const held = (symbol: string, extra: Partial<FundingAsset> = {}) =>
  ({
    assetId: `nep141:${symbol.toLowerCase()}`,
    symbol,
    chain: 'arb',
    decimals: 6,
    amount: 5_000_000n,
    usdValue: 5,
    ...extra,
  }) satisfies FundingAsset;

const WETH_ASSET: ReserveAsset = {
  symbol: 'WETH',
  decimals: 18,
  markets: [FAKE_BASE],
  priceUsd: 3000,
};

describe('toAtomic', () => {
  it('parses what the amount input lets through, a partial value as 0', () => {
    expect(toAtomic('1.5', 6)).toBe(1_500_000n);
    expect(toAtomic('', 6)).toBe(0n);
    expect(toAtomic('.', 6)).toBe(0n);
  });
});

describe('rescale', () => {
  it('moves between decimals, rounding down', () => {
    expect(rescale(1_500_000n, 6, 18)).toBe(1_500_000_000_000_000_000n);
    expect(rescale(1_999_999n, 6, 0)).toBe(1n);
  });
});

describe('pickFunding', () => {
  const rows = [
    held('USDT', { unavailableReason: 'not supported' }),
    held('USDC'),
    held('ETH', { decimals: 18, amount: 10n ** 18n }),
  ];

  it('takes the picked balance when connected, else the first that can fund a loan', () => {
    const base = {
      connected: true,
      rows,
      collateralPick: undefined,
      collateralAssets: [],
    };

    expect(pickFunding({ ...base, fundingId: 'nep141:eth' }).symbol).toBe(
      'ETH',
    );
    expect(pickFunding({ ...base, fundingId: undefined }).symbol).toBe('USDC');
  });

  it('funds with the collateral picked, at its decimals, while not connected', () => {
    expect(
      pickFunding({
        connected: false,
        rows: [],
        fundingId: undefined,
        collateralPick: 'WETH',
        collateralAssets: [WETH_ASSET],
      }),
    ).toEqual({ asset: undefined, symbol: 'WETH', decimals: 18 });
  });

  it('drops a collateral pick no market can take any more, for the default', () => {
    const pick = (collateralAssets: ReserveAsset[]) =>
      pickFunding({
        connected: false,
        rows: [],
        fundingId: undefined,
        collateralPick: 'cbBTC',
        collateralAssets,
      }).symbol;

    const cbbtc: ReserveAsset = {
      symbol: 'cbBTC',
      decimals: 8,
      markets: [FAKE_BASE],
      priceUsd: 90_000,
    };

    expect(pick([WETH_ASSET, cbbtc])).toBe('cbBTC');
    // Capped since (left out of the list), or now "Coming soon".
    expect(pick([WETH_ASSET])).toBe('WETH');
    expect(pick([WETH_ASSET, { ...cbbtc, comingSoon: true }])).toBe('WETH');
  });

  it('falls back to any pickable collateral when the default is not', () => {
    const wpol: ReserveAsset = {
      symbol: 'WPOL',
      decimals: 18,
      markets: [FAKE_BASE],
      priceUsd: 0.08,
    };

    expect(
      pickFunding({
        connected: false,
        rows: [],
        fundingId: undefined,
        collateralPick: 'cbBTC',
        collateralAssets: [{ ...WETH_ASSET, comingSoon: true }, wpol],
      }).symbol,
    ).toBe('WPOL');
  });
});

describe('supplyFunding', () => {
  const WBTC_SOON: ReserveAsset = {
    symbol: 'WBTC',
    decimals: 8,
    markets: [FAKE_BASE],
    priceUsd: 90_000,
    comingSoon: true,
  };

  const collateralAssets = [WETH_ASSET, WBTC_SOON];

  it('keeps the balances a market takes as themselves, on any chain', () => {
    const rows = [
      held('ETH', { chain: 'near' }),
      held('weth', { chain: 'sol' }),
      held('SOL', { chain: 'sol' }),
      held('USDC'),
      held('COCA', { chain: 'base' }),
    ];

    const { rows: kept } = supplyFunding({
      fundingAssets: { rows, status: 'ready' },
      collateralAssets,
      marketsSettled: true,
    });

    expect(kept.map(({ symbol, chain }) => `${symbol}@${chain}`)).toEqual([
      'ETH@near',
      'weth@sol',
    ]);
  });

  it('keeps held BTC for a cbBTC reserve, on any chain', () => {
    const CBBTC: ReserveAsset = {
      symbol: 'cbBTC',
      decimals: 8,
      markets: [FAKE_BASE],
      priceUsd: 90_000,
    };

    const { rows } = supplyFunding({
      fundingAssets: {
        rows: [held('BTC', { chain: 'btc' }), held('BTC', { chain: 'near' })],
        status: 'ready',
      },
      collateralAssets: [WETH_ASSET, CBBTC],
      marketsSettled: true,
    });

    expect(
      rows.map(({ chain, unavailableReason }) => [chain, unavailableReason]),
    ).toEqual([
      ['btc', undefined],
      ['near', undefined],
    ]);
  });

  it('marks a balance whose reserve is coming soon, keeping an earlier reason', () => {
    const { rows } = supplyFunding({
      fundingAssets: {
        rows: [
          held('WBTC'),
          held('WBTC', {
            chain: 'eth',
            unavailableReason: 'Not supported yet',
          }),
        ],
        status: 'ready',
      },
      collateralAssets,
      marketsSettled: true,
    });

    expect(rows.map(({ unavailableReason }) => unavailableReason)).toEqual([
      'Coming soon',
      'Not supported yet',
    ]);
  });

  it('is loading until every market has settled', () => {
    const status = (
      walletStatus: 'idle' | 'loading' | 'ready' | 'error',
      marketsSettled: boolean,
    ) =>
      supplyFunding({
        fundingAssets: { rows: [], status: walletStatus },
        collateralAssets,
        marketsSettled,
      }).status;

    expect(status('ready', false)).toBe('loading');
    expect(status('ready', true)).toBe('ready');
    expect(status('error', false)).toBe('error');
    expect(status('idle', false)).toBe('idle');
  });
});

describe('supplyIn', () => {
  const funding = (symbol: string) => ({
    asset: undefined,
    symbol,
    decimals: 18,
  });

  it('reads the collateral choice in a market, and values the amount at its oracle', () => {
    const { choice, amountUsd } = supplyIn({
      snapshot: pairSnapshot(FAKE_BASE),
      funding: funding('WETH'),
      atomic: 10n ** 18n,
    });

    expect(choice?.reserve.symbol).toBe('WETH');
    expect(amountUsd).toBe(3000);
  });

  it('has no choice and no price before a market is known, or where it is not taken', () => {
    expect(
      supplyIn({ snapshot: undefined, funding: funding('WETH'), atomic: 1n }),
    ).toEqual({ choice: undefined, amountUsd: undefined });
    expect(
      supplyIn({
        snapshot: pairSnapshot(FAKE_BASE),
        funding: funding('USDC'),
        atomic: 1n,
      }),
    ).toEqual({ choice: undefined, amountUsd: undefined });
  });
});
