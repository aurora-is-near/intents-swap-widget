import { actionRecipe } from '@aurora-is-near/intents-connect';
import { isAddressEqual } from 'viem';
import type { Address } from 'viem';
import type {
  IntentsConnectActionsApi,
  SupportedToken,
} from '@aurora-is-near/intents-connect';

import { collateralDestination } from '@/domains/borrow/utils/recipe';
import type { SupplyParams } from '@/domains/addCollateral/utils/recipe';
import type { BorrowParams } from '@/domains/borrow/utils/recipe';
import type { RepayParams } from '@/domains/repay/utils/recipe';
import type { WithdrawParams } from '@/domains/withdraw/utils/recipe';

import { bridgeInInputs } from '../utils/bridgeInInputs';
import { listDeliveredTokens } from '../utils/deliveredTokens';
import {
  MORPHO_BORROW_ACTION,
  MORPHO_BORROW_INTENT,
  MORPHO_REPAY_ACTION,
  MORPHO_REPAY_INTENT,
  MORPHO_SUPPLY_ACTION,
  MORPHO_SUPPLY_INTENT,
  MORPHO_WITHDRAW_ACTION,
  MORPHO_WITHDRAW_INTENT,
  morphoBorrowTitle,
  morphoRepayTitle,
  morphoSupplyTitle,
  morphoWithdrawTitle,
} from './config/actions';
import { MORPHO_BLUE_MARKETS } from './config/registry';
import { aprOf, borrowSharesToAssets, bpsOf } from './reads/math';
import { readMorphoMarket } from './reads/readMorphoMarket';
import type {
  BorrowReserve,
  CollateralReserve,
  LendingMarket,
  LendingMarketAdapter,
  MarketSnapshot,
  MarketUserPosition,
} from '../types';
import type { SupportedTokensApi } from '../utils/deliveredTokens';
import type { MorphoMarket } from './config/registry';
import type {
  MorphoMarketState,
  MorphoReadClient,
} from './reads/readMorphoMarket';

const MORPHO_BLUE_ADAPTER_ID = 'morpho-blue';

/**
 * Morpho has only a liquidation LTV; a new loan's maximum is kept this far
 * below it, the buffer the LTV slider keeps below Aave's liquidation LTV.
 */
const MAX_LTV_MARGIN_BPS = 500;

/**
 * The snapshot's base currency: the loan token (USDC), counted as one dollar,
 * with Aave's eight decimals. Morpho prices the collateral in the loan token,
 * so health and liquidation figures don't depend on that peg.
 */
const BASE_CURRENCY_UNIT = 10n ** 8n;

/** The oracle's price scale (`ORACLE_PRICE_SCALE`). */
const ORACLE_PRICE_SCALE = 10n ** 36n;

export type MorphoBlueAdapterOptions = {
  /** Intents Connect, for the tokens 1Click delivers. */
  api: SupportedTokensApi;
  /** The read client for a chain, such as `getClient` from `../config/clients`. */
  getClient: (chainId: number) => MorphoReadClient;
  /** The hosted actions API the steps are resolved from. */
  actionsApi: Pick<IntentsConnectActionsApi, 'resolveAction'>;
};

const toLendingMarket = (market: MorphoMarket): LendingMarket => ({
  id: `${MORPHO_BLUE_ADAPTER_ID}:${market.chain}:${market.slug}`,
  provider: MORPHO_BLUE_ADAPTER_ID,
  name: 'Morpho',
  marketName: `Morpho ${market.collateral.symbol}/${market.loan.symbol}`,
  chain: market.chain,
  chainId: market.chainId,
  chainLabel: market.chainLabel,
});

/** The registry entry behind `market`; throws for one it doesn't list. */
const morphoMarketOf = (market: LendingMarket): MorphoMarket => {
  const morpho = MORPHO_BLUE_MARKETS.find(
    (entry) => toLendingMarket(entry).id === market.id,
  );

  if (!morpho) {
    throw new Error(`Morpho Blue: unknown market ${market.id}`);
  }

  return morpho;
};

/** Throws unless `reserve` is the market's `role` token. */
const assertToken = (
  morpho: MorphoMarket,
  role: 'loan' | 'collateral',
  reserve: Pick<BorrowReserve, 'asset' | 'symbol'>,
) => {
  if (!isAddressEqual(reserve.asset, morpho[role].address)) {
    throw new Error(
      `Morpho ${morpho.chainLabel} ${morpho.slug}: ${reserve.symbol} (${reserve.asset}) is not its ${role === 'loan' ? 'loan token' : 'collateral'}`,
    );
  }
};

/** The market's one collateral and one borrow, priced from its oracle. */
export const toMorphoSnapshot = (
  morpho: MorphoMarket,
  state: Pick<MorphoMarketState, 'totals' | 'currentBorrowRate' | 'price'>,
): MarketSnapshot => {
  const { collateral: coll, loan } = morpho;
  const liquidationLtvBps = bpsOf(morpho.lltv);
  const { totalSupplyAssets, totalBorrowAssets } = state.totals;

  const collateral: CollateralReserve = {
    asset: coll.address,
    symbol: coll.symbol,
    decimals: coll.decimals,
    assetId: coll.assetId,
    maxLtvBps: Math.max(0, liquidationLtvBps - MAX_LTV_MARGIN_BPS),
    liquidationLtvBps,
    priceBase:
      (state.price * 10n ** BigInt(coll.decimals) * BASE_CURRENCY_UNIT) /
      (ORACLE_PRICE_SCALE * 10n ** BigInt(loan.decimals)),
    ...(coll.native && { nativeDelivery: true }),
  };

  const borrow: BorrowReserve = {
    asset: loan.address,
    symbol: loan.symbol,
    decimals: loan.decimals,
    assetId: loan.assetId,
    variableBorrowApr: aprOf(state.currentBorrowRate),
    availableLiquidity:
      totalSupplyAssets > totalBorrowAssets
        ? totalSupplyAssets - totalBorrowAssets
        : 0n,
    priceBase: BASE_CURRENCY_UNIT,
  };

  return {
    market: toLendingMarket(morpho),
    baseCurrencyUnit: BASE_CURRENCY_UNIT,
    collateral: [collateral],
    borrowable: [borrow],
  };
};

/**
 * The snapshot with only the tokens 1Click delivers by the registry's asset
 * id, skipping those it marks `(DEPRECATED)`: a pair with either token
 * missing lists nothing, as Aave drops a reserve 1Click can't deliver.
 */
export const withDeliveredTokens = (
  snapshot: MarketSnapshot,
  tokens: readonly SupportedToken[],
): MarketSnapshot => {
  const delivered = new Set(
    tokens
      .filter(({ symbol }) => !/\(deprecated\)$/i.test(symbol ?? ''))
      .map(({ assetId }) => assetId),
  );

  const listed =
    snapshot.collateral.every(({ assetId }) => delivered.has(assetId)) &&
    snapshot.borrowable.every(({ assetId }) => delivered.has(assetId));

  return listed ? snapshot : { ...snapshot, collateral: [], borrowable: [] };
};

/** `owner`'s collateral and debt in the market, per asked asset. */
export const toMorphoUserPosition = (
  morpho: MorphoMarket,
  state: MorphoMarketState,
  assets: readonly Address[],
): MarketUserPosition => {
  const borrowShares = state.position?.borrowShares ?? 0n;
  const collateral = state.position?.collateral ?? 0n;

  return {
    blockNumber: state.blockNumber,
    reserves: assets.map((asset) => {
      if (isAddressEqual(asset, morpho.collateral.address)) {
        return { asset, supplied: collateral, variableDebt: 0n };
      }

      if (isAddressEqual(asset, morpho.loan.address)) {
        return {
          asset,
          // Supplying the loan token lends it, which Borrow never does.
          supplied: 0n,
          variableDebt: borrowSharesToAssets(borrowShares, state.totals),
          borrowShares,
        };
      }

      return { asset, supplied: 0n, variableDebt: 0n };
    }),
  };
};

/**
 * Morpho Blue's isolated markets on the registry's chains
 * (`MORPHO_BLUE_MARKETS`): one `LendingMarket` per market, each with one
 * collateral and one borrow. A snapshot is one pinned read of the market,
 * its oracle and its rate model, beside 1Click's delivered tokens (a failed
 * list rejects). The tokens and their 1Click asset ids come from the
 * registry, which mirrors the hosted actions' tables, so every listed pair is
 * one the actions cover; one 1Click no longer delivers lists nothing.
 * Snapshots read at the same time share one token list request, dropped once
 * it settles. Caching is left to the caller.
 */
export const createMorphoBlueAdapter = ({
  api,
  getClient,
  actionsApi,
}: MorphoBlueAdapterOptions): LendingMarketAdapter => {
  let inFlightTokens: Promise<SupportedToken[]> | undefined;

  const deliveredTokens = () => {
    inFlightTokens ??= listDeliveredTokens(api).finally(() => {
      inFlightTokens = undefined;
    });

    return inFlightTokens;
  };

  return {
    id: MORPHO_BLUE_ADAPTER_ID,

    listMarkets: async () => MORPHO_BLUE_MARKETS.map(toLendingMarket),

    getMarketSnapshot: async (market) => {
      const morpho = morphoMarketOf(market);
      const [tokens, state] = await Promise.all([
        deliveredTokens(),
        readMorphoMarket(getClient(morpho.chainId), morpho),
      ]);

      return withDeliveredTokens(toMorphoSnapshot(morpho, state), tokens);
    },

    readUserPosition: async (market, owner, assets) => {
      const morpho = morphoMarketOf(market);

      return toMorphoUserPosition(
        morpho,
        await readMorphoMarket(getClient(morpho.chainId), morpho, owner),
        assets,
      );
    },

    borrowRecipe: ({ market, collateral, borrow, flow }) => {
      const morpho = morphoMarketOf(market);

      assertToken(morpho, 'collateral', collateral);
      assertToken(morpho, 'loan', borrow);

      return actionRecipe<BorrowParams>({
        api: actionsApi,
        actionId: MORPHO_BORROW_ACTION.id,
        version: MORPHO_BORROW_ACTION.version,
        expectedSha256Hash: MORPHO_BORROW_ACTION.sha256Hash,
        id: `morpho-borrow:${market.id}`,
        intent: MORPHO_BORROW_INTENT,
        title: morphoBorrowTitle(morpho),
        flow,
        destination: collateralDestination(morpho, collateral),
        inputs: (ctx, params) => ({
          chain: morpho.chain,
          collateral: morpho.collateral.input,
          borrowAsset: morpho.loan.input,
          borrowAmount: params.borrowAmount,
          recipient: params.recipient ?? ctx.userAddress,
          // Steps-only: the collateral the steps spend, which the runner
          // varies (the post-fee amount).
          ...(flow === 'bridge-in'
            ? bridgeInInputs(
                'borrow',
                ctx,
                {
                  originAsset: params.originAsset,
                  amount: params.originAmount,
                },
                'originAmount',
              )
            : { amount: ctx.amount }),
        }),
      });
    },

    // A full repay passes the debt's borrow shares (`params.shares`): Morpho
    // reverts on a repay above the debt, so assets can't clear it.
    repayRecipe: ({ market, borrow, flow }) => {
      const morpho = morphoMarketOf(market);

      assertToken(morpho, 'loan', borrow);

      return actionRecipe<RepayParams>({
        api: actionsApi,
        actionId: MORPHO_REPAY_ACTION.id,
        version: MORPHO_REPAY_ACTION.version,
        expectedSha256Hash: MORPHO_REPAY_ACTION.sha256Hash,
        id: `morpho-repay:${market.id}`,
        intent: MORPHO_REPAY_INTENT,
        title: morphoRepayTitle(morpho),
        flow,
        destination: {
          chain: morpho.chain,
          assetId: borrow.assetId,
          tokenAddress: borrow.asset,
        },
        inputs: (ctx, params) => ({
          chain: morpho.chain,
          collateral: morpho.collateral.input,
          debtAsset: morpho.loan.input,
          ...(params.shares !== undefined && { shares: params.shares }),
          ...(flow === 'bridge-in'
            ? {
                ...bridgeInInputs('repay', ctx, params),
                // `amount` is the debt token asked of 1Click.
                swapType: 'EXACT_OUTPUT',
              }
            : { amount: ctx.amount }),
        }),
      });
    },

    withdrawRecipe: ({ market, collateral }) => {
      const morpho = morphoMarketOf(market);

      assertToken(morpho, 'collateral', collateral);

      return actionRecipe<WithdrawParams>({
        api: actionsApi,
        actionId: MORPHO_WITHDRAW_ACTION.id,
        version: MORPHO_WITHDRAW_ACTION.version,
        expectedSha256Hash: MORPHO_WITHDRAW_ACTION.sha256Hash,
        id: `morpho-withdraw:${market.id}`,
        intent: MORPHO_WITHDRAW_INTENT,
        title: morphoWithdrawTitle(morpho),
        flow: 'out-operation',
        destination: collateralDestination(morpho, collateral),
        inputs: (ctx, { recipient, destinationAsset }) => ({
          chain: morpho.chain,
          collateral: morpho.collateral.input,
          debtAsset: morpho.loan.input,
          amount: ctx.amount,
          destinationAsset,
          recipient,
          // The runner appends its own payout, sized after the fee.
          payoutStep: false,
        }),
      });
    },

    supplyRecipe: ({ market, collateral, flow }) => {
      const morpho = morphoMarketOf(market);

      assertToken(morpho, 'collateral', collateral);

      return actionRecipe<SupplyParams>({
        api: actionsApi,
        actionId: MORPHO_SUPPLY_ACTION.id,
        version: MORPHO_SUPPLY_ACTION.version,
        expectedSha256Hash: MORPHO_SUPPLY_ACTION.sha256Hash,
        id: `morpho-supply:${market.id}`,
        intent: MORPHO_SUPPLY_INTENT,
        title: morphoSupplyTitle(morpho),
        flow,
        destination: collateralDestination(morpho, collateral),
        inputs: (ctx, params) => ({
          chain: morpho.chain,
          collateral: morpho.collateral.input,
          debtAsset: morpho.loan.input,
          ...(flow === 'bridge-in'
            ? {
                ...bridgeInInputs('supply', ctx, params),
                // `amount` is what the user pays.
                swapType: 'EXACT_INPUT',
              }
            : { amount: ctx.amount }),
        }),
      });
    },
  };
};
