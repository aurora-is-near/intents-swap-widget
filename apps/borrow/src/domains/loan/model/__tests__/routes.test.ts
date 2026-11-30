import { IntentsApiError } from '@aurora-is-near/intents-connect';
import { describe, expect, it } from 'vitest';

import {
  FAKE_ARB,
  FAKE_BASE,
  FAKE_POL,
  pairSnapshot,
  weth,
} from '@/tests/fakeMarkets';
import type { FundingAsset } from '@/domains/wallet/types';

import {
  isNoRoute,
  probeAmount,
  routeCandidates,
  routeQuoteRequest,
  routeState,
  routeSummary,
} from '../routes';
import type { RouteStatus } from '../routes';

const ETH_ON_BASE: FundingAsset = {
  assetId: 'nep141:base.omft.near',
  symbol: 'ETH',
  chain: 'base',
  decimals: 18,
  amount: 2n * 10n ** 18n,
};

describe('routeCandidates', () => {
  it('gives each market taking the collateral, with the asset it is delivered as there', () => {
    const snapshots = [
      pairSnapshot(FAKE_BASE, {
        collateral: [
          weth({ assetId: 'nep141:base.omft.near', nativeDelivery: true }),
        ],
      }),
      pairSnapshot(FAKE_ARB, {
        collateral: [
          weth({ assetId: 'nep141:arb.omft.near', nativeDelivery: true }),
        ],
      }),
      // Not among the collateral markets: not checked.
      pairSnapshot(FAKE_POL),
    ];

    expect(routeCandidates(snapshots, 'ETH', [FAKE_ARB, FAKE_BASE])).toEqual([
      { marketId: FAKE_ARB.id, destinationAssetId: 'nep141:arb.omft.near' },
      { marketId: FAKE_BASE.id, destinationAssetId: 'nep141:base.omft.near' },
    ]);
  });

  it('skips a market whose snapshot is not read, or that cannot take the asset', () => {
    const snapshots = [pairSnapshot(FAKE_BASE, { collateral: [] })];

    expect(routeCandidates(snapshots, 'ETH', [FAKE_BASE, FAKE_ARB])).toEqual(
      [],
    );
  });
});

describe('probeAmount', () => {
  it('checks the typed amount', () => {
    expect(probeAmount(5n, ETH_ON_BASE)).toBe(5n);
  });

  it('checks $100 worth before an amount is typed, never the whole of a large balance', () => {
    // 500 ETH worth $1,500,000: $100 of it is 1/15,000 of the balance.
    expect(
      probeAmount(0n, { amount: 500n * 10n ** 18n, usdValue: 1_500_000 }),
    ).toBe((500n * 10n ** 18n) / 15_000n);
  });

  it('checks the whole balance when it is worth $100 or less, or unpriced', () => {
    expect(probeAmount(0n, { amount: 10n ** 16n, usdValue: 30 })).toBe(
      10n ** 16n,
    );
    expect(probeAmount(0n, { amount: 10n ** 16n })).toBe(10n ** 16n);
  });
});

describe('routeQuoteRequest', () => {
  it('is a dry exact-input quote from the held asset to the collateral', () => {
    const request = routeQuoteRequest({
      origin: ETH_ON_BASE,
      destinationAssetId: 'nep141:arb.omft.near',
      amount: 10n ** 18n,
      refundTo: '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21',
      now: Date.UTC(2026, 10, 30, 12),
    });

    expect(request).toEqual({
      dry: true,
      swapType: 'EXACT_INPUT',
      slippageTolerance: 100,
      originAsset: 'nep141:base.omft.near',
      depositType: 'ORIGIN_CHAIN',
      destinationAsset: 'nep141:arb.omft.near',
      amount: '1000000000000000000',
      refundTo: '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21',
      refundType: 'ORIGIN_CHAIN',
      recipient: '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21',
      recipientType: 'DESTINATION_CHAIN',
      deadline: '2026-11-30T12:10:00.000Z',
      quoteWaitingTimeMs: 0,
    });
  });

  it('quotes native NEAR as wNEAR, to a placeholder EVM recipient', () => {
    const request = routeQuoteRequest({
      origin: { assetId: 'native-near' },
      destinationAssetId: 'nep141:arb.omft.near',
      amount: 1n,
      refundTo: 'alice.near',
      now: 0,
    });

    expect(request.originAsset).toBe('nep141:wrap.near');
    expect(request.refundTo).toBe('alice.near');
    // Not the burn address, which 1Click refuses.
    expect(request.recipient).toBe(
      '0x0000000000000000000000000000000000000001',
    );
  });
});

describe('isNoRoute', () => {
  const apiError = (status: number, body: unknown) =>
    new IntentsApiError('request failed', status, body);

  it('is a 400 saying 1Click has no liquidity or route', () => {
    expect(
      isNoRoute(apiError(400, { message: 'No liquidity available' })),
    ).toBe(true);
    expect(isNoRoute(apiError(400, { error: 'No route found' }))).toBe(true);
  });

  it('is not anything that cannot tell', () => {
    expect(
      isNoRoute(
        apiError(400, {
          message: 'Amount is too low for bridge, try at least 1000',
        }),
      ),
    ).toBe(false);
    expect(
      isNoRoute(apiError(429, { message: 'No liquidity available' })),
    ).toBe(false);
    expect(isNoRoute(new Error('No liquidity available'))).toBe(false);
  });
});

describe('routeState', () => {
  const candidates = [
    { marketId: FAKE_BASE.id, destinationAssetId: 'base' },
    { marketId: FAKE_ARB.id, destinationAssetId: 'arb' },
  ];

  const stateOf = (
    entries: [string, RouteStatus][],
    { checked = true, marketsSettled = true } = {},
  ) =>
    routeState({
      checked,
      marketsSettled,
      candidates,
      statuses: new Map(entries),
    });

  it('drops the markets without a route, and resolves once every check answers', () => {
    const state = stateOf([
      [FAKE_BASE.id, 'ok'],
      [FAKE_ARB.id, 'none'],
    ]);

    expect([...state.reachable]).toEqual([FAKE_BASE.id]);
    expect(state.unreachable).toEqual([FAKE_ARB.id]);
    expect(state.resolved).toBe(true);
    expect(state.noRoute).toBe(false);
  });

  it('counts an unanswered check as reachable but not resolved', () => {
    const state = stateOf([[FAKE_BASE.id, 'ok']]);

    expect([...state.reachable]).toEqual([FAKE_BASE.id, FAKE_ARB.id]);
    expect(state.pending).toEqual([FAKE_ARB.id]);
    expect(state.resolved).toBe(false);
  });

  it('has no route when every market answers none', () => {
    expect(
      stateOf([
        [FAKE_BASE.id, 'none'],
        [FAKE_ARB.id, 'none'],
      ]).noRoute,
    ).toBe(true);
  });

  it('unchecked, takes every market and resolves with the markets', () => {
    expect(stateOf([], { checked: false })).toMatchObject({
      unreachable: [],
      pending: [],
      resolved: true,
      noRoute: false,
    });
    expect(
      stateOf([], { checked: false, marketsSettled: false }).resolved,
    ).toBe(false);
  });
});

describe('routeSummary', () => {
  const pair = { collateral: 'WETH', borrow: 'USDC' };

  const row = (
    market: typeof FAKE_BASE,
    apr: number,
    extra: { maxLtvBps?: number; liquidityUsd?: number } = {},
  ) => ({
    market,
    apr,
    maxLtvBps: extra.maxLtvBps ?? 8000,
    liquidityUsd: extra.liquidityUsd ?? 1_000_000,
  });

  const base = {
    resolved: true,
    selected: { market: FAKE_BASE, apr: 0.0485 },
    rows: [row(FAKE_ARB, 0.0441), row(FAKE_BASE, 0.0485), row(FAKE_POL, 0.06)],
    unreachable: [FAKE_ARB.id],
    loanUsd: 1000,
    ltv: 50,
    held: ETH_ON_BASE,
    pair,
  };

  it('names the held asset, the borrow and the chosen pool, with its rate', () => {
    expect(routeSummary(base)).toMatchObject({
      originSymbol: 'ETH',
      borrowSymbol: 'USDC',
      chain: 'base',
      chainLabel: 'Base',
      apr: 0.0485,
    });
  });

  it('compares every pool with the pair, the chosen one first, then by rate', () => {
    expect(
      routeSummary(base)?.pools.map(({ chain, status }) => [chain, status]),
    ).toEqual([
      ['base', 'chosen'],
      ['arb', 'noRoute'],
      ['pol', 'higherRate'],
    ]);
  });

  it('says a pool lacks liquidity for the loan, or the LTV is above its max', () => {
    const statusOf = (extra: { maxLtvBps?: number; liquidityUsd?: number }) =>
      routeSummary({
        ...base,
        rows: [row(FAKE_BASE, 0.0485), row(FAKE_POL, 0.06, extra)],
      })?.pools[1]?.status;

    expect(statusOf({ liquidityUsd: 500 })).toBe('lowLiquidity');
    expect(statusOf({ maxLtvBps: 4000 })).toBe('ltvTooHigh');
  });

  it('is the best deal when the chosen pool is the cheapest one open', () => {
    expect(routeSummary(base)?.best).toBe(true);
  });

  it('is not the best deal when a cheaper pool is open: that one is tagged lower rate', () => {
    // The user picked Polygon's 6% while Base lends at 4.85%.
    const summary = routeSummary({
      ...base,
      selected: { market: FAKE_POL, apr: 0.06 },
    });

    expect(summary?.best).toBe(false);
    expect(summary?.pools.map(({ chain, status }) => [chain, status])).toEqual([
      ['pol', 'chosen'],
      ['arb', 'noRoute'],
      ['base', 'lowerRate'],
    ]);
  });

  it('is not the best deal when the chosen pool cannot lend the loan', () => {
    expect(
      routeSummary({
        ...base,
        rows: [row(FAKE_BASE, 0.0485, { liquidityUsd: 500 })],
      })?.best,
    ).toBe(false);
  });

  it('names the collateral while unchecked, and nothing until resolved', () => {
    expect(routeSummary({ ...base, held: undefined })?.originSymbol).toBe(
      'WETH',
    );
    expect(routeSummary({ ...base, resolved: false })).toBeUndefined();
  });
});
