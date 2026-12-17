import { describe, expect, it, vi } from 'vitest';
import type {
  ActionResolution,
  IntentsConnectActionsApi,
  StepContext,
  SupportedToken,
} from '@aurora-is-near/intents-connect';

import { createMorphoBlueAdapter } from '..';
import {
  MORPHO_BORROW_ACTION,
  MORPHO_REPAY_ACTION,
  MORPHO_SUPPLY_ACTION,
  MORPHO_WITHDRAW_ACTION,
} from '../config/actions';
import { MORPHO_BLUE_MARKETS } from '../config/registry';
import golden from './morphoActions.golden.json';
import type {
  BorrowReserve,
  CollateralReserve,
  LendingMarket,
} from '../../types';
import type { SupportedTokensApi } from '../../utils/deliveredTokens';
import type { MorphoReadClient } from '../reads/readMorphoMarket';

/**
 * The Morpho Blue adapter: its markets, a snapshot and a position read from
 * a fake client, and its recipes against what the real `morpho-blue-*`
 * scripts resolve (`morphoActions.golden.json`, recorded with
 * `bin/action-resolve` from aurora-is-near/intents-connect-actions PRs #7 to
 * #10). A recipe that sends other inputs finds no recording and fails, and
 * the SDK checks each recorded execution against the recipe's intent, title
 * and destination.
 */

type GoldenEntry = {
  key: string;
  inputs: Record<string, unknown>;
  resolution: ActionResolution;
};

const ENTRIES = golden as GoldenEntry[];

const INTERMEDIARY = '0x00000000000000000000000000000000000000aa';
const RECIPIENT = '0x00000000000000000000000000000000000000bb';
const OWNER = '0x00000000000000000000000000000000000000cc';
const SOL = 'nep141:sol.omft.near';
const SOL_WALLET = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';

const [WETH_USDC, CBBTC_USDC] = MORPHO_BLUE_MARKETS;

const sameInputs = (a: unknown, b: unknown) =>
  JSON.stringify(a, Object.keys(a as object).sort()) ===
  JSON.stringify(b, Object.keys(b as object).sort());

const resolveAction = vi.fn<IntentsConnectActionsApi['resolveAction']>(
  async (actionId, { version, inputs, expectedSha256Hash }) => {
    const entry = ENTRIES.find(
      ({ resolution, inputs: recorded }) =>
        resolution.actionId === actionId && sameInputs(recorded, inputs),
    );

    if (!entry) {
      throw new Error(`no recording for ${actionId} ${JSON.stringify(inputs)}`);
    }

    expect(version).toBe(entry.resolution.version);
    expect(expectedSha256Hash).toBe(entry.resolution.actionSha256Hash);

    return entry.resolution;
  },
);

/** 3,000 USDC per ETH, as the oracle scales it (1e36 · loan / collateral). */
const ETH_PRICE = (3_000n * 10n ** 6n * 10n ** 36n) / 10n ** 18n;

/** 5% a year, per second. */
const RATE = 1_585_489_599n;

/** At 80% utilization the curve gives 11/12 of the rate at target: `RATE`. */
const RATE_AT_TARGET = (RATE * 12n) / 11n;

const NOW = 1_700_000_000n;

const client: MorphoReadClient = {
  getBlockNumber: vi.fn(async () => 101n),
  getBlock: vi.fn(async () => ({ timestamp: NOW })) as never,
  multicall: vi.fn(
    async ({ contracts }: Parameters<MorphoReadClient['multicall']>[0]) => {
      const names = contracts.map((contract) => contract.functionName);

      if (names[0] === 'borrowRateView') {
        return [RATE];
      }

      return [
        // supply, its shares, borrow, its shares, last update, fee
        [
          1_000_000_000_000n,
          1_000_000_000_000_000_000n,
          800_000_000_000n,
          800_000_000_000_000_000n,
          NOW,
          0n,
        ],
        ETH_PRICE,
        RATE_AT_TARGET,
        ...(names.includes('position')
          ? [[0n, 100_000_000_000_000n, 2n * 10n ** 18n]]
          : []),
      ];
    },
  ),
};

/** 1Click's delivered tokens: every registry token, as Base lists them. */
const deliveredOnBase = () =>
  MORPHO_BLUE_MARKETS.flatMap(({ collateral, loan }) => [
    { assetId: collateral.assetId, symbol: collateral.symbol },
    { assetId: loan.assetId, symbol: loan.symbol },
  ]) as SupportedToken[];

const listSupportedTokens = vi.fn<SupportedTokensApi['listSupportedTokens']>(
  async () => ({ in: [], out: deliveredOnBase() }),
);

const adapter = createMorphoBlueAdapter({
  api: { listSupportedTokens },
  getClient: () => client,
  actionsApi: { resolveAction },
});

const marketOf = async (slug: string): Promise<LendingMarket> => {
  const markets = await adapter.listMarkets();
  const market = markets.find(({ id }) => id.endsWith(`:${slug}`));

  if (!market) {
    throw new Error(slug);
  }

  return market;
};

const collateralOf = (
  market: (typeof MORPHO_BLUE_MARKETS)[number],
): CollateralReserve => ({
  asset: market.collateral.address,
  symbol: market.collateral.symbol,
  decimals: market.collateral.decimals,
  assetId: market.collateral.assetId,
  maxLtvBps: 8_100,
  liquidationLtvBps: 8_600,
  priceBase: 1n,
  ...(market.collateral.native && { nativeDelivery: true }),
});

const usdcOf = (
  market: (typeof MORPHO_BLUE_MARKETS)[number],
): BorrowReserve => ({
  asset: market.loan.address,
  symbol: 'USDC',
  decimals: 6,
  assetId: market.loan.assetId,
  variableBorrowApr: 0.05,
  availableLiquidity: 1n,
  priceBase: 1n,
});

const ctx: StepContext = {
  intermediary: INTERMEDIARY,
  userAddress: RECIPIENT,
  amount: '{MIN_AMOUNT_OUT}',
};

const stepsOf = (key: string) =>
  ENTRIES.find((entry) => entry.key === key)!.resolution.execution.steps;

describe('Morpho Blue adapter', () => {
  it('lists one market per whitelisted pair, named for My positions', async () => {
    expect(await adapter.listMarkets()).toEqual([
      {
        id: 'morpho-blue:base:weth-usdc',
        provider: 'morpho-blue',
        name: 'Morpho',
        marketName: 'Morpho WETH/USDC',
        chain: 'base',
        chainId: 8453,
        chainLabel: 'Base',
      },
      expect.objectContaining({
        id: 'morpho-blue:base:cbbtc-usdc',
        marketName: 'Morpho cbBTC/USDC',
      }),
    ]);
  });

  it('snapshots the market: its collateral priced by its oracle, its USDC at the rate model’s APR', async () => {
    const snapshot = await adapter.getMarketSnapshot(
      await marketOf('weth-usdc'),
    );

    expect(snapshot.baseCurrencyUnit).toBe(10n ** 8n);
    expect(snapshot.collateral).toEqual([
      {
        asset: WETH_USDC!.collateral.address,
        symbol: 'WETH',
        decimals: 18,
        assetId: 'nep141:base.omft.near',
        // LLTV 86%, a new loan kept 5 points below it.
        maxLtvBps: 8_100,
        liquidationLtvBps: 8_600,
        priceBase: 3_000n * 10n ** 8n,
        nativeDelivery: true,
      },
    ]);
    expect(snapshot.borrowable).toEqual([
      expect.objectContaining({
        asset: WETH_USDC!.loan.address,
        symbol: 'USDC',
        priceBase: 10n ** 8n,
        availableLiquidity: 200_000_000_000n,
      }),
    ]);
    expect(snapshot.borrowable[0]!.variableBorrowApr).toBeCloseTo(0.05, 4);
  });

  it('lists nothing for a pair 1Click no longer delivers', async () => {
    listSupportedTokens.mockResolvedValueOnce({
      in: [],
      out: deliveredOnBase().map((token) =>
        token.assetId === WETH_USDC!.collateral.assetId
          ? { ...token, symbol: 'ETH (DEPRECATED)' }
          : token,
      ),
    });

    const snapshot = await adapter.getMarketSnapshot(
      await marketOf('weth-usdc'),
    );

    expect(snapshot).toMatchObject({ collateral: [], borrowable: [] });
  });

  it('rejects when the delivered tokens can’t be read', async () => {
    listSupportedTokens.mockRejectedValueOnce(new Error('responded 503'));

    await expect(
      adapter.getMarketSnapshot(await marketOf('weth-usdc')),
    ).rejects.toThrow('responded 503');
  });

  it('reads a position: the collateral, and the debt from its shares', async () => {
    const market = await marketOf('weth-usdc');
    const read = await adapter.readUserPosition!(market, OWNER, [
      WETH_USDC!.collateral.address,
      WETH_USDC!.loan.address,
    ]);

    expect(read).toEqual({
      blockNumber: 100n,
      reserves: [
        {
          asset: WETH_USDC!.collateral.address,
          supplied: 2n * 10n ** 18n,
          variableDebt: 0n,
        },
        {
          asset: WETH_USDC!.loan.address,
          supplied: 0n,
          variableDebt: 100_000_000n,
          borrowShares: 100_000_000_000_000n,
        },
      ],
    });
  });

  it('borrows through the pinned action, bridging into ETH', async () => {
    const market = await marketOf('weth-usdc');
    const recipe = adapter.borrowRecipe({
      market,
      collateral: collateralOf(WETH_USDC!),
      borrow: usdcOf(WETH_USDC!),
      flow: 'bridge-in',
    });

    expect(recipe).toMatchObject({
      intent: 'morpho_borrow',
      title: 'Borrow USDC against ETH on Morpho Base',
    });

    await expect(
      'buildSteps' in recipe
        ? recipe.buildSteps(ctx, {
            borrowAmount: '1500000000',
            originAsset: SOL,
            originAmount: '5000000000',
          })
        : undefined,
    ).resolves.toEqual(stepsOf('borrow-eth-bridge-in'));
    expect(resolveAction).toHaveBeenLastCalledWith(
      MORPHO_BORROW_ACTION.id,
      expect.anything(),
    );
  });

  it('borrows steps-only against cbBTC already at the intermediary', async () => {
    const recipe = adapter.borrowRecipe({
      market: await marketOf('cbbtc-usdc'),
      collateral: collateralOf(CBBTC_USDC!),
      borrow: usdcOf(CBBTC_USDC!),
      flow: 'steps-only',
    });

    await expect(
      'buildSteps' in recipe
        ? recipe.buildSteps(
            { ...ctx, amount: '100000000' },
            { borrowAmount: '30000000000' },
          )
        : undefined,
    ).resolves.toEqual(stepsOf('borrow-cbbtc-steps-only'));
  });

  it('refuses a reserve that is not the market’s', async () => {
    const market = await marketOf('cbbtc-usdc');

    expect(() =>
      adapter.borrowRecipe({
        market,
        collateral: collateralOf(WETH_USDC!),
        borrow: usdcOf(CBBTC_USDC!),
        flow: 'bridge-in',
      }),
    ).toThrow(/is not its collateral/);
  });

  it('repays in full by the debt’s shares, and steps-only by assets', async () => {
    const full = adapter.repayRecipe!({
      market: await marketOf('weth-usdc'),
      borrow: usdcOf(WETH_USDC!),
      flow: 'bridge-in',
    });

    await expect(
      full.buildSteps(ctx, {
        originAsset: SOL,
        amount: '1200000000',
        shares: '998765432101234567',
      }),
    ).resolves.toEqual(stepsOf('repay-eth-full-by-shares'));
    expect(resolveAction).toHaveBeenLastCalledWith(
      MORPHO_REPAY_ACTION.id,
      expect.anything(),
    );

    const waiting = adapter.repayRecipe!({
      market: await marketOf('cbbtc-usdc'),
      borrow: usdcOf(CBBTC_USDC!),
      flow: 'steps-only',
    });

    await expect(
      waiting.buildSteps({ ...ctx, amount: '990000' }, {}),
    ).resolves.toEqual(stepsOf('repay-cbbtc-steps-only'));
  });

  it('withdraws ETH for the runner to pay out', async () => {
    const recipe = adapter.withdrawRecipe!({
      market: await marketOf('weth-usdc'),
      collateral: collateralOf(WETH_USDC!),
    });

    expect(recipe.flow).toBe('out-operation');

    await expect(
      recipe.buildSteps(
        { ...ctx, amount: '250000000000000000' },
        { recipient: SOL_WALLET, destinationAsset: SOL },
      ),
    ).resolves.toEqual(stepsOf('withdraw-eth-to-sol'));
    expect(resolveAction).toHaveBeenLastCalledWith(
      MORPHO_WITHDRAW_ACTION.id,
      expect.anything(),
    );
  });

  it('adds cbBTC collateral bridged in', async () => {
    const recipe = adapter.supplyRecipe!({
      market: await marketOf('cbbtc-usdc'),
      collateral: collateralOf(CBBTC_USDC!),
      flow: 'bridge-in',
    });

    await expect(
      recipe.buildSteps(ctx, { originAsset: SOL, amount: '1000000000' }),
    ).resolves.toEqual(stepsOf('supply-cbbtc-bridge-in'));
    expect(resolveAction).toHaveBeenLastCalledWith(
      MORPHO_SUPPLY_ACTION.id,
      expect.anything(),
    );
  });
});
