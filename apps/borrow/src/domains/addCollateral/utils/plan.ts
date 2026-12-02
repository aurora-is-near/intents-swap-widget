import { toQuoteAssetId } from '@aurora-is-near/intents-connect';
import type { ExecutionPlan } from '@aurora-is-near/intents-connect';

import { bridgeInDeposit } from '@/domains/borrow/utils/plan';
import type { BorrowOrigin } from '@/domains/borrow/utils/plan';
import type {
  CollateralReserve,
  LendingMarket,
  LendingMarketAdapter,
} from '@/domains/markets/types';

import type { SupplyParams } from './recipe';

export type SupplyPlanInput = {
  adapter: Pick<LendingMarketAdapter, 'supplyRecipe'>;
  market: LendingMarket;
  /** The loan's collateral reserve. */
  collateral: CollateralReserve;
  /** The wallet token the user pays with. */
  origin: BorrowOrigin;
  /** What the user pays, in the origin token's atomic units. */
  amount: bigint;
};

/**
 * A plan that bridges `amount` of the user's token into the loan's
 * collateral on the market's chain (`EXACT_INPUT`: the user names what they
 * spend), where the intermediary supplies what arrives for itself, as the
 * adapter's supply recipe says. The borrow plan (`buildBorrowPlan`) less its
 * borrow.
 */
export const buildSupplyPlan = ({
  adapter,
  market,
  collateral,
  origin,
  amount,
}: SupplyPlanInput): ExecutionPlan<SupplyParams> => {
  if (!adapter.supplyRecipe) {
    throw new Error(
      `${market.name} ${market.chainLabel}: adding collateral is not available`,
    );
  }

  return {
    recipe: adapter.supplyRecipe({ market, collateral, flow: 'bridge-in' }),
    params: { originAsset: toQuoteAssetId(origin), amount: amount.toString() },
    ...bridgeInDeposit({
      origin,
      amount,
      destinationAsset: collateral.assetId,
      swapType: 'EXACT_INPUT',
    }),
  };
};
