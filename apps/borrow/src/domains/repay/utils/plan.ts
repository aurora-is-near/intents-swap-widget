import { toQuoteAssetId } from '@aurora-is-near/intents-connect';
import type { ExecutionPlan } from '@aurora-is-near/intents-connect';

import { bridgeInDeposit } from '@/domains/borrow/utils/plan';
import type { BorrowOrigin } from '@/domains/borrow/utils/plan';
import type {
  BorrowReserve,
  LendingMarket,
  LendingMarketAdapter,
} from '@/domains/markets/types';

import type { RepayParams } from './recipe';

export type RepayPlanInput = {
  adapter: Pick<LendingMarketAdapter, 'repayRecipe'>;
  market: LendingMarket;
  /** The loan's debt reserve. */
  borrow: BorrowReserve;
  /** The wallet token the user pays with. */
  origin: BorrowOrigin;
  /** Debt-token atomic units asked of 1Click, the fee included. */
  amount: bigint;
  /** Repay these borrow shares (`RepayParams.shares`), where the protocol takes them. */
  shares?: bigint;
};

/**
 * A plan that bridges the user's token into exactly `amount` of the debt
 * token on the market's chain (`EXACT_OUTPUT`: the user pays what it costs),
 * where the intermediary repays its own debt with what arrives, as the
 * adapter's repay recipe says. The same token on the same chain is a plain
 * deposit through 1Click.
 */
export const buildRepayPlan = ({
  adapter,
  market,
  borrow,
  origin,
  amount,
  shares,
}: RepayPlanInput): ExecutionPlan<RepayParams> => {
  if (!adapter.repayRecipe) {
    throw new Error(
      `${market.name} ${market.chainLabel}: repay is not available`,
    );
  }

  return {
    recipe: adapter.repayRecipe({ market, borrow, flow: 'bridge-in' }),
    params: {
      originAsset: toQuoteAssetId(origin),
      amount: amount.toString(),
      ...(shares !== undefined && { shares: shares.toString() }),
    },
    ...bridgeInDeposit({
      origin,
      amount,
      destinationAsset: borrow.assetId,
      swapType: 'EXACT_OUTPUT',
    }),
  };
};
