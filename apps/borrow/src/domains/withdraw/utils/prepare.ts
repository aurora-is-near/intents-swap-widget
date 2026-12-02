import type { Address } from 'viem';
import type { OutOperationPlan } from '@aurora-is-near/intents-connect';

import { ManageError } from '@/domains/manage/utils/manageError';
import { shownSymbol } from '@/domains/positions/model/reserves';
import type {
  CollateralReserve,
  LendingMarket,
  LendingMarketAdapter,
} from '@/domains/markets/types';
import type { LoanPosition } from '@/domains/positions/types';

import type { WithdrawParams } from './recipe';

/** What `start()` reads and plans a withdraw from. */
export type WithdrawInput = {
  adapter: Pick<LendingMarketAdapter, 'withdrawRecipe' | 'readUserPosition'>;
  market: LendingMarket;
  /** The loan's collateral reserve, as the market's snapshot lists it. */
  collateral: CollateralReserve;
  /**
   * The market's borrowable reserves: none may still be owed, so a loan
   * shown as repaid before the positions read caught up can't withdraw.
   */
  debtAssets: readonly Address[];
  position: LoanPosition;
  /** Where the collateral is paid out (an EVM address on the loan's chain). */
  recipient: Address;
};

/** The confirm dialog's figures (line 1472's rows). */
export type WithdrawFigures = {
  /** Supplied when read, collateral atomic units. */
  amount: bigint;
  decimals: number;
  symbol: string;
  recipient: Address;
};

/**
 * The service's fee for the out-operation is paid from the collateral it
 * releases: refused before signing above this share of it (5%).
 */
const MAX_FEE_BPS = 500n;

/** Basis points 1Click may slip by when it pays the collateral out. */
const WITHDRAW_SLIPPAGE_BPS = 100;

/**
 * The out-operation that withdraws all of the intermediary's collateral and
 * has 1Click pay it out, as itself on the loan's chain, to `recipient`.
 * `amount` is what was supplied when read, and the steps withdraw exactly
 * that: interest accrued since stays supplied.
 */
const buildWithdrawPlan = ({
  adapter,
  market,
  collateral,
  position,
  recipient,
  amount,
}: Pick<
  WithdrawInput,
  'adapter' | 'market' | 'collateral' | 'position' | 'recipient'
> & {
  amount: bigint;
}): OutOperationPlan<WithdrawParams> => {
  if (!adapter.withdrawRecipe) {
    throw new Error(
      `${market.name} ${market.chainLabel}: withdraw is not available`,
    );
  }

  return {
    recipe: adapter.withdrawRecipe({ market, collateral }),
    params: { recipient, destinationAsset: collateral.assetId },
    amount: amount.toString(),
    quote: {
      destinationAsset: collateral.assetId,
      recipient,
      slippageTolerance: WITHDRAW_SLIPPAGE_BPS,
    },
    maxNetworkFee: ((amount * MAX_FEE_BPS) / 10_000n).toString(),
    // The runner withdraws as the wallet connected when it runs, which may
    // have been switched since the loan was read.
    validateExecution: ({ details }) => {
      if (
        details.intermediaryAddress.toLowerCase() !==
        position.owner.toLowerCase()
      ) {
        throw new ManageError(
          'ownerMismatch',
          'This wallet does not hold the loan',
        );
      }
    },
  };
};

/**
 * The withdraw's reads: the position on-chain (no debt left, collateral
 * still supplied), then the plan sized from it. There is no dry run of an
 * out-operation before it runs: the runner measures its fee itself.
 */
export const prepareWithdraw = async (
  input: WithdrawInput,
): Promise<{
  plan: OutOperationPlan<WithdrawParams>;
  figures: WithdrawFigures;
}> => {
  const { adapter, market, collateral, debtAssets, position } = input;

  if (!adapter.readUserPosition) {
    throw new Error(
      `${market.name} ${market.chainLabel}: positions can't be read`,
    );
  }

  const read = await adapter.readUserPosition(
    market,
    position.owner.toLowerCase() as Address,
    [collateral.asset, ...debtAssets],
  );

  const [held, ...debts] = read.reserves;

  if (debts.some(({ variableDebt }) => variableDebt > 0n)) {
    throw new ManageError('debtRemaining', 'Debt is still owed on this loan');
  }

  const amount = held?.supplied ?? 0n;

  if (amount <= 0n) {
    throw new ManageError(
      'nothingSupplied',
      'No collateral is left to withdraw',
    );
  }

  return {
    plan: buildWithdrawPlan({ ...input, amount }),
    figures: {
      amount,
      decimals: collateral.decimals,
      // As 1Click delivers it: the native token for a wrapped-native reserve.
      symbol: shownSymbol(position.collateral, collateral),
      recipient: input.recipient,
    },
  };
};
