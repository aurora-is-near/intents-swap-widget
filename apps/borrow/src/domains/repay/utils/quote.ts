import type { Address } from 'viem';

import { checkOriginGas } from '@/domains/borrow/utils/borrowPreChecks';
import { ManageError } from '@/domains/manage/utils/manageError';
import type { FundingAsset } from '@/domains/wallet/types';
import type {
  BorrowReserve,
  LendingMarket,
  LendingMarketAdapter,
} from '@/domains/markets/types';
import type { LoanPosition } from '@/domains/positions/types';

import { projectedRisk } from '../model/repayForm';
import { previewRepay } from './preview';
import { repayTarget } from './sizing';
import type { PreviewRepayPlan, RepayPreview } from './preview';

/** What `start()` reads and prices a repay from. */
export type RepayInput = {
  adapter: Pick<LendingMarketAdapter, 'repayRecipe' | 'readUserPosition'>;
  market: LendingMarket;
  /** The loan's debt reserve, as the market's snapshot lists it. */
  borrow: BorrowReserve;
  /** The loan, as My positions read it: its owner, and the dialog's figures. */
  position: LoanPosition;
  /** The wallet token paid with. */
  origin: FundingAsset;
  /** Whole percent of the debt, 1 to 100. */
  pct: number;
  /** The wallet's balances, for the gas pre-check; skipped when unread. */
  fundingRows: readonly FundingAsset[] | undefined;
};

/** The confirm dialog's figures (line 1461's rows) and what sized them. */
export type RepayFigures = {
  /** What the user pays. */
  pay: { amount: bigint; decimals: number; symbol: string; usd?: number };
  /** Debt applied: the target, in debt-token atomic units, and in dollars. */
  applied: { amount: bigint; usd: number };
  /** The on-chain debt when quoted. */
  debt: bigint;
  /** What the repay is sized to apply at least (`repayTarget`). */
  target: bigint;
  /** It clears the debt. */
  full: boolean;
  /** Paid with another token than the debt's: 1Click converts it. */
  conversion: boolean;
  /** After the repay; `null` once nothing is owed. */
  ltv: number | null;
  health: number | null;
};

const ownerOf = (position: Pick<LoanPosition, 'owner'>) =>
  position.owner.toLowerCase() as Address;

/** The loan's variable debt in `borrow`, read on-chain now. */
const readDebt = async ({
  adapter,
  market,
  borrow,
  position,
}: Pick<RepayInput, 'adapter' | 'market' | 'borrow' | 'position'>) => {
  if (!adapter.readUserPosition) {
    throw new Error(
      `${market.name} ${market.chainLabel}: positions can't be read`,
    );
  }

  const read = await adapter.readUserPosition(market, ownerOf(position), [
    borrow.asset,
  ]);

  return read.reserves[0]?.variableDebt ?? 0n;
};

/**
 * The repay's reads and dry runs: the debt read on-chain, the target sized
 * from it, the two-pass dry run, then the wallet's balance and gas for what
 * it costs.
 */
export const quoteRepay = async (
  input: RepayInput,
  preview: PreviewRepayPlan,
): Promise<{ preview: RepayPreview; figures: RepayFigures }> => {
  const { position, borrow, origin, pct } = input;
  const debt = await readDebt(input);

  if (debt <= 0n) {
    throw new ManageError('nothingOwed', 'This loan has no debt left');
  }

  const { target, full } = repayTarget({
    debt,
    pct,
    variableBorrowApr: borrow.variableBorrowApr,
  });

  const previewed = await previewRepay({
    preview,
    adapter: input.adapter,
    market: input.market,
    borrow,
    origin,
    target,
    owner: ownerOf(position),
  });

  const { quote } = previewed.preview.execution;
  const amountIn = BigInt(quote.amountIn);

  if (amountIn > origin.amount) {
    throw new ManageError(
      'insufficient',
      `Not enough ${origin.symbol} to pay ${amountIn}`,
    );
  }

  if (
    checkOriginGas({ rows: input.fundingRows, origin, amount: amountIn }) ===
    'short'
  ) {
    throw new ManageError(
      'noGas',
      `Not enough gas on ${origin.chain} for the deposit`,
    );
  }

  const appliedShare = full ? 1 : Number(target) / Number(debt);
  const payUsd =
    quote.amountInUsd === undefined ? NaN : Number(quote.amountInUsd);

  const risk = projectedRisk(position, full ? 100 : appliedShare * 100);

  return {
    preview: previewed,
    figures: {
      pay: {
        amount: amountIn,
        decimals: origin.decimals,
        symbol: origin.symbol,
        ...(Number.isFinite(payUsd) && { usd: payUsd }),
      },
      applied: {
        amount: full ? debt : target,
        usd: position.debtUsd * appliedShare,
      },
      debt,
      target,
      full,
      conversion: origin.assetId !== borrow.assetId,
      ...risk,
    },
  };
};

/**
 * Right before a full repay runs: the debt read again. Interest accrues
 * while the user signs; the interest buffer covers it, so this refuses only
 * once the debt outgrew it (the confirm dialog sat open for hours), with the
 * payoff now.
 */
export const precheckRepay = async (
  input: RepayInput | undefined,
  figures: RepayFigures,
): Promise<void> => {
  if (!input || !figures.full) {
    return;
  }

  const debt = await readDebt(input);

  // A full repay applies up to `target` (the debt then, plus the buffer).
  if (debt >= figures.target) {
    throw new ManageError(
      'debtChanged',
      'The debt grew past the quoted payoff',
      (input.position.debtUsd * Number(debt)) / Number(figures.debt),
    );
  }
};
