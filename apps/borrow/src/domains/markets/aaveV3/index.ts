import {
  actionRecipe,
  BACKEND_PLACEHOLDERS,
} from '@aurora-is-near/intents-connect';
import type {
  IntentsConnectActionsApi,
  StepContext,
  SupportedToken,
} from '@aurora-is-near/intents-connect';

import { collateralDestination } from '@/domains/borrow/utils/recipe';
import type { SupplyParams } from '@/domains/addCollateral/utils/recipe';
import type { BorrowParams } from '@/domains/borrow/utils/recipe';
import type { RepayParams } from '@/domains/repay/utils/recipe';
import type { WithdrawParams } from '@/domains/withdraw/utils/recipe';

import {
  AAVE_BORROW_INTENT,
  AAVE_BORROW_MARKETS,
  aaveBorrowTitle,
  BORROW_ACTION,
} from './config/borrowAction';
import {
  AAVE_REPAY_INTENT,
  AAVE_SUPPLY_INTENT,
  AAVE_WITHDRAW_INTENT,
  aaveRepayTitle,
  aaveSupplyTitle,
  aaveWithdrawTitle,
  REPAY_ACTION,
  SUPPLY_ACTION,
  WITHDRAW_ACTION,
} from './config/manageActions';
import { AAVE_V3_MARKETS } from './config/registry';
import { readAaveUserPosition } from './positions/readAaveUserPosition';
import { readAaveReserves } from './reserves';
import {
  actionPairOf,
  borrowSymbolOf,
  collateralSymbolOf,
  markCoverage,
  onlyCovered,
} from './utils/coverage';
import {
  intersectSupported,
  listDeliveredTokens,
  withDeliveredAssets,
} from './utils/supported';
import type {
  BorrowReserve,
  CollateralReserve,
  LendingMarket,
  LendingMarketAdapter,
  MarketSnapshot,
  RepayRecipeInput,
  SupplyRecipeInput,
  WithdrawRecipeInput,
} from '../types';
import type { ActionPin } from './config/manageActions';
import type { AaveMarket } from './config/registry';
import type { AaveReadClient } from './reserves';
import type { SupportedTokensApi } from './utils/supported';

const AAVE_V3_ADAPTER_ID = 'aave-v3';

export type AaveV3AdapterOptions = {
  /** The Intents Connect client: what 1Click can deliver. */
  api: SupportedTokensApi;
  /** The read client for a chain, such as `getClient` from `./config/clients`. */
  getClient: (chainId: number) => AaveReadClient;
  /** The hosted actions API the borrow steps are resolved from. */
  actionsApi: Pick<IntentsConnectActionsApi, 'resolveAction'>;
  /**
   * The repay, withdraw and supply pins; `config/manageActions.ts`'s by
   * default. A missing one leaves its recipe out, so My positions doesn't
   * offer that action.
   */
  actions?: { repay?: ActionPin; withdraw?: ActionPin; supply?: ActionPin };
};

/**
 * A bridge-in's amount inputs: the bridged asset and amount, which the action
 * needs for its quote though the runner keeps its own and takes only the
 * steps. Those steps spend `{MIN_AMOUNT_OUT}`, which only the placeholder fee
 * strategy (the default) substitutes; under `threeRound` the runner's concrete
 * amounts would never reach them, so that fails here. `amountParam` is the
 * recipe param `amount` comes from, for the error.
 */
const bridgeInInputs = (
  action: 'borrow' | 'repay' | 'supply',
  ctx: StepContext,
  { originAsset, amount }: { originAsset?: string; amount?: string },
  amountParam = 'amount',
) => {
  if (ctx.amount !== BACKEND_PLACEHOLDERS.minAmountOut) {
    throw new Error(
      `the ${action} action spends ${BACKEND_PLACEHOLDERS.minAmountOut} on bridge-in; plan it with the placeholder fee strategy`,
    );
  }

  if (originAsset === undefined || amount === undefined) {
    throw new Error(
      `a bridge-in ${action} needs params.originAsset and params.${amountParam}`,
    );
  }

  return { originAsset, amount };
};

/** The repay action's `debtAsset` for `borrow`; throws for one it doesn't cover. */
const debtSymbolOf = (
  market: AaveMarket,
  borrow: Pick<BorrowReserve, 'asset' | 'symbol'>,
) => {
  const symbol = borrowSymbolOf(market, borrow);

  if (!symbol) {
    throw new Error(
      `Aave V3 ${market.chainLabel}: the repay action does not cover ${borrow.symbol} (${borrow.asset})`,
    );
  }

  return symbol;
};

/** The named action's `collateral` for `collateral`; throws as above. */
const suppliedSymbolOf = (
  action: 'withdraw' | 'supply',
  market: AaveMarket,
  collateral: Pick<CollateralReserve, 'asset' | 'symbol' | 'nativeDelivery'>,
) => {
  const symbol = collateralSymbolOf(market, collateral);

  if (!symbol) {
    throw new Error(
      `Aave V3 ${market.chainLabel}: the ${action} action does not cover ${collateral.symbol} (${collateral.asset})`,
    );
  }

  return symbol;
};

const toLendingMarket = (market: AaveMarket): LendingMarket => ({
  id: `${AAVE_V3_ADAPTER_ID}:${market.chain}`,
  provider: AAVE_V3_ADAPTER_ID,
  name: 'Aave',
  marketName: 'Aave V3',
  chain: market.chain,
  chainId: market.chainId,
  chainLabel: market.chainLabel,
});

/** The registry entry behind `market`; throws for a market it doesn't list. */
const aaveMarketOf = (market: LendingMarket): AaveMarket => {
  const aave = AAVE_V3_MARKETS.find(
    (entry) => toLendingMarket(entry).id === market.id,
  );

  if (!aave) {
    throw new Error(`Aave V3: unknown market ${market.id}`);
  }

  return aave;
};

/**
 * Aave V3 on the registry's chains (`AAVE_V3_MARKETS`). A snapshot is the
 * reserves 1Click can deliver: the supported token list first (a failed list
 * rejects), then one pinned read of only those reserves. Those the borrow
 * action does not cover stay listed, marked `coming-soon`. Those closed to
 * new loans are kept apart (`closed`), to repay and withdraw. Caching is left to
 * the caller (react-query in `useMarketSnapshots`); snapshots read at the same
 * time share one token list request, which is dropped once it settles, so a
 * failure is never reused.
 */
export const createAaveV3Adapter = ({
  api,
  getClient,
  actionsApi,
  actions = {
    repay: REPAY_ACTION,
    withdraw: WITHDRAW_ACTION,
    supply: SUPPLY_ACTION,
  },
}: AaveV3AdapterOptions): LendingMarketAdapter => {
  let inFlightTokens: Promise<SupportedToken[]> | undefined;

  const deliveredTokens = () => {
    inFlightTokens ??= listDeliveredTokens(api).finally(() => {
      inFlightTokens = undefined;
    });

    return inFlightTokens;
  };

  // The hosted `aave-v3-repay` action as a recipe. The debt token arrives
  // as itself (borrowed tokens are never native), so the destination is the
  // reserve's ERC-20.
  const repayRecipeWith =
    (pin: ActionPin) =>
    ({ market, borrow, flow }: RepayRecipeInput) => {
      const aave = aaveMarketOf(market);
      const debtAsset = debtSymbolOf(aave, borrow);
      const token = AAVE_BORROW_MARKETS[aave.chain].borrow[debtAsset]!;

      return actionRecipe<RepayParams>({
        api: actionsApi,
        actionId: pin.id,
        version: pin.version,
        expectedSha256Hash: pin.sha256Hash,
        id: `aave-repay:${toLendingMarket(aave).id}:${token.label}`,
        intent: AAVE_REPAY_INTENT,
        title: aaveRepayTitle(aave, token),
        flow,
        destination: {
          chain: aave.chain,
          assetId: borrow.assetId,
          tokenAddress: borrow.asset,
        },
        inputs: (ctx, params) => ({
          chain: aave.chain,
          debtAsset,
          // Steps-only: the debt token the steps spend, which the runner
          // varies (the post-fee amount).
          ...(flow === 'bridge-in'
            ? {
                ...bridgeInInputs('repay', ctx, params),
                // `amount` is the debt token asked of 1Click.
                swapType: 'EXACT_OUTPUT',
              }
            : { amount: ctx.amount }),
        }),
      });
    };

  // The hosted `aave-v3-withdraw` out-operation as a recipe: its destination
  // is what the steps release at the intermediary, which 1Click pays out.
  const withdrawRecipeWith =
    (pin: ActionPin) =>
    ({ market, collateral }: WithdrawRecipeInput) => {
      const aave = aaveMarketOf(market);
      const symbol = suppliedSymbolOf('withdraw', aave, collateral);
      const token = AAVE_BORROW_MARKETS[aave.chain].collateral[symbol]!;

      return actionRecipe<WithdrawParams>({
        api: actionsApi,
        actionId: pin.id,
        version: pin.version,
        expectedSha256Hash: pin.sha256Hash,
        id: `aave-withdraw:${toLendingMarket(aave).id}:${token.label}`,
        intent: AAVE_WITHDRAW_INTENT,
        title: aaveWithdrawTitle(aave, token),
        flow: 'out-operation',
        destination: collateralDestination(aave, collateral),
        inputs: (ctx, { recipient, destinationAsset }) => ({
          chain: aave.chain,
          collateral: symbol,
          amount: ctx.amount,
          destinationAsset,
          recipient,
          // The runner appends its own payout, sized after the fee.
          payoutStep: false,
        }),
      });
    };

  // The hosted `aave-v3-supply` action as a recipe: Add collateral. The
  // collateral arrives as 1Click delivers the reserve (the gas token for
  // native collateral), as for the borrow.
  const supplyRecipeWith =
    (pin: ActionPin) =>
    ({ market, collateral, flow }: SupplyRecipeInput) => {
      const aave = aaveMarketOf(market);
      const symbol = suppliedSymbolOf('supply', aave, collateral);
      const token = AAVE_BORROW_MARKETS[aave.chain].collateral[symbol]!;

      return actionRecipe<SupplyParams>({
        api: actionsApi,
        actionId: pin.id,
        version: pin.version,
        expectedSha256Hash: pin.sha256Hash,
        id: `aave-supply:${toLendingMarket(aave).id}:${token.label}`,
        intent: AAVE_SUPPLY_INTENT,
        title: aaveSupplyTitle(aave, token),
        flow,
        destination: collateralDestination(aave, collateral),
        inputs: (ctx, params) => ({
          chain: aave.chain,
          collateral: symbol,
          // Steps-only: the collateral the steps spend, which the runner
          // varies (the post-fee amount).
          ...(flow === 'bridge-in'
            ? {
                ...bridgeInInputs('supply', ctx, params),
                // `amount` is what the user pays.
                swapType: 'EXACT_INPUT',
              }
            : { amount: ctx.amount }),
        }),
      });
    };

  return {
    id: AAVE_V3_ADAPTER_ID,

    listMarkets: async () => AAVE_V3_MARKETS.map(toLendingMarket),

    getMarketSnapshot: async (market): Promise<MarketSnapshot> => {
      const aave = aaveMarketOf(market);
      // The delivered tokens are listed while the reserves are read: they
      // only filter which reserves the multicall reads. Every promise is
      // awaited here, so the first failure is the one reported.
      const supporting = deliveredTokens().then((tokens) =>
        intersectSupported(tokens, aave),
      );

      const assets = supporting.then((supported) => supported.assets);

      const [supported, reserves] = await Promise.all([
        supporting,
        readAaveReserves(getClient(aave.chainId), aave, { assets }),
        assets,
      ]);

      return {
        market: toLendingMarket(aave),
        baseCurrencyUnit: reserves.baseCurrencyUnit,
        ...markCoverage(aave, withDeliveredAssets(reserves, supported)),
        closed: onlyCovered(
          aave,
          withDeliveredAssets(reserves.closed, supported),
        ),
      };
    },

    // The hosted `aave-v3-borrow` action as a recipe: the reserves are
    // mapped to its input symbols by chain and address (or native delivery),
    // and a reserve it does not cover throws. Each build resolves the pinned
    // action; the runner takes only its steps.
    borrowRecipe: ({ market, collateral, borrow, flow }) => {
      const aave = aaveMarketOf(market);
      const pair = actionPairOf(aave, collateral, borrow);
      const table = AAVE_BORROW_MARKETS[aave.chain];
      const supplied = table.collateral[pair.collateral]!;
      const borrowed = table.borrow[pair.borrowAsset]!;

      return actionRecipe<BorrowParams>({
        api: actionsApi,
        actionId: BORROW_ACTION.id,
        version: BORROW_ACTION.version,
        expectedSha256Hash: BORROW_ACTION.sha256Hash,
        id: `aave-borrow:${toLendingMarket(aave).id}:${supplied.label}:${borrowed.label}`,
        intent: AAVE_BORROW_INTENT,
        title: aaveBorrowTitle(aave, supplied, borrowed),
        flow,
        // As 1Click delivers the reserve: the asset id it lists, and no
        // contract for native delivery. The SDK checks it is what the action
        // resolves.
        destination: collateralDestination(aave, collateral),
        inputs: (ctx, params) => ({
          chain: aave.chain,
          collateral: pair.collateral,
          borrowAsset: pair.borrowAsset,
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

    readUserPosition: (market, owner, assets) => {
      const aave = aaveMarketOf(market);

      return readAaveUserPosition(getClient(aave.chainId), aave, owner, assets);
    },

    ...(actions.repay && { repayRecipe: repayRecipeWith(actions.repay) }),
    ...(actions.withdraw && {
      withdrawRecipe: withdrawRecipeWith(actions.withdraw),
    }),
    ...(actions.supply && { supplyRecipe: supplyRecipeWith(actions.supply) }),
  };
};
