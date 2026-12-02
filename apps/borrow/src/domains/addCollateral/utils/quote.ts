import type {
  Execution,
  ExecutionPlan,
  ExecutionPreview,
} from '@aurora-is-near/intents-connect';

import { checkOriginGas } from '@/domains/borrow/utils/borrowPreChecks';
import { ManageError } from '@/domains/manage/utils/manageError';
import { driftDown } from '@/domains/manage/utils/quoteDrift';
import { shownSymbol } from '@/domains/positions/model/reserves';
import type { FundingAsset } from '@/domains/wallet/types';
import type {
  CollateralReserve,
  LendingMarket,
  LendingMarketAdapter,
} from '@/domains/markets/types';
import type { LoanPosition } from '@/domains/positions/types';

import {
  collateralUsdOf,
  projectedRiskAfterAdd,
} from '../model/addCollateralForm';
import { buildSupplyPlan } from './plan';
import type { SupplyParams } from './recipe';

/** What `start()` prices an Add collateral from. */
export type AddCollateralInput = {
  adapter: Pick<LendingMarketAdapter, 'supplyRecipe'>;
  market: LendingMarket;
  /** The loan's collateral reserve, as the market's snapshot lists it. */
  collateral: CollateralReserve;
  /** The loan, as My positions read it: its owner, and the dialog's figures. */
  position: LoanPosition;
  /** The wallet token paid with. */
  origin: FundingAsset;
  /** What the user pays, in the origin token's atomic units. */
  amount: bigint;
  /** The wallet's balances, for the gas pre-check; skipped when unread. */
  fundingRows: readonly FundingAsset[] | undefined;
};

/** `useExecution().preview`, narrowed to a supply plan. */
export type PreviewSupplyPlan = (
  plan: ExecutionPlan<SupplyParams>,
) => Promise<ExecutionPreview<SupplyParams>>;

/** The confirm dialog's figures. */
export type AddCollateralFigures = {
  /** What the user pays. */
  pay: { amount: bigint; decimals: number; symbol: string; usd?: number };
  /**
   * The least collateral supplied (`promisedAmount`). What is supplied is
   * the real execution's `minAmountOut`, refused below this.
   */
  added: { amount: bigint; decimals: number; symbol: string; usd?: number };
  /** Paid with another token than the collateral: 1Click converts it. */
  conversion: boolean;
  /** After the supply, against the minimum added; `null` with no debt. */
  ltv: number | null;
  health: number | null;
};

/** Headroom for the service's fee to grow by, in basis points (20%). */
const FEE_HEADROOM_BPS = 2_000n;

/**
 * The collateral the dialog promises: the dry run's `minAmountOut` (net of
 * the service's fee) less what the quote and the fee may move by until the
 * real execution is created.
 */
const promisedAmount = (minAmountOut: bigint, networkFee: bigint): bigint => {
  const promised =
    driftDown(minAmountOut) - (networkFee * FEE_HEADROOM_BPS) / 10_000n;

  return promised > 0n ? promised : 1n;
};

/**
 * Checks the real execution before the wallet signs it: the service quotes
 * again when it creates it, and `{MIN_AMOUNT_OUT}` is filled in from that.
 */
const assertAdds =
  (promised: bigint) =>
  ({ quote, details }: Execution): void => {
    if (
      details.networkFee === undefined ||
      BigInt(quote.minAmountOut) < promised
    ) {
      throw new ManageError(
        'quoteMoved',
        'Less collateral would be added than confirmed; get a new quote',
      );
    }
  };

/**
 * Add collateral's checks and dry run: the wallet's balance and gas for what
 * it pays, one dry run (`EXACT_INPUT` needs no fee sizing: the fee comes out
 * of what arrives, and all of that is supplied), then the dialog's figures
 * against the minimum that arrives.
 */
export const quoteAddCollateral = async (
  input: AddCollateralInput,
  preview: PreviewSupplyPlan,
): Promise<{
  preview: ExecutionPreview<SupplyParams>;
  figures: AddCollateralFigures;
}> => {
  const { position, collateral, origin, amount } = input;

  if (amount > origin.amount) {
    throw new ManageError(
      'insufficient',
      `Not enough ${origin.symbol} to pay ${amount}`,
    );
  }

  if (checkOriginGas({ rows: input.fundingRows, origin, amount }) === 'short') {
    throw new ManageError(
      'noGas',
      `Not enough gas on ${origin.chain} for the deposit`,
    );
  }

  const previewed = await preview(buildSupplyPlan(input));
  const { quote, details } = previewed.execution;

  if (details.networkFee === undefined) {
    throw new ManageError(
      'feeNotEstimated',
      'The service could not estimate its fee; get a new quote',
    );
  }

  const intermediary = previewed.plan.prepared?.intermediary;

  if (
    intermediary !== undefined &&
    intermediary.toLowerCase() !== position.owner.toLowerCase()
  ) {
    throw new ManageError(
      'ownerMismatch',
      'This wallet does not hold the loan',
    );
  }

  const added = promisedAmount(
    BigInt(quote.minAmountOut),
    BigInt(details.networkFee),
  );

  const addedUsd = collateralUsdOf(position, added, collateral.decimals);
  const payUsd =
    quote.amountInUsd === undefined ? NaN : Number(quote.amountInUsd);

  return {
    preview: {
      ...previewed,
      plan: { ...previewed.plan, validateExecution: assertAdds(added) },
    },
    figures: {
      pay: {
        amount: BigInt(quote.amountIn),
        decimals: origin.decimals,
        symbol: origin.symbol,
        ...(Number.isFinite(payUsd) && { usd: payUsd }),
      },
      added: {
        amount: added,
        decimals: collateral.decimals,
        symbol: shownSymbol(position.collateral, collateral),
        ...(addedUsd !== undefined && { usd: addedUsd }),
      },
      conversion: origin.assetId !== collateral.assetId,
      ...projectedRiskAfterAdd(position, addedUsd ?? 0),
    },
  };
};
