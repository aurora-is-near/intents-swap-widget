import type { Address } from 'viem';
import type { Execution } from '@aurora-is-near/intents-connect';

import { checkOriginGas } from '@/domains/borrow/utils/borrowPreChecks';
import { ManageError } from '@/domains/manage/utils/manageError';
import { driftUp } from '@/domains/manage/utils/quoteDrift';
import type { FundingAsset } from '@/domains/wallet/types';
import type {
  BorrowReserve,
  LendingMarket,
  LendingMarketAdapter,
} from '@/domains/markets/types';
import type { LoanPosition } from '@/domains/positions/types';

import { debtUsdOf, projectedRisk } from '../model/repayForm';
import { previewRepay } from './preview';
import { repayBySharesTarget, repayTarget } from './sizing';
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
  /** What the user pays, and at most once the quote moved. */
  pay: {
    amount: bigint;
    max: bigint;
    decimals: number;
    symbol: string;
    usd?: number;
  };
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

/**
 * The loan's variable debt in `borrow`, read on-chain now, and its borrow
 * shares where the protocol holds them.
 */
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

  const reserve = read.reserves[0];

  return {
    debt: reserve?.variableDebt ?? 0n,
    borrowShares: reserve?.borrowShares,
  };
};

/**
 * What the repay asks 1Click for: by shares where the protocol holds the
 * debt in them (`repayBySharesTarget`), else by assets (`repayTarget`).
 */
const sizeRepay = ({
  debt,
  borrowShares,
  pct,
  variableBorrowApr,
}: {
  debt: bigint;
  borrowShares: bigint | undefined;
  pct: number;
  variableBorrowApr: number;
}) => {
  if (borrowShares === undefined) {
    const sized = repayTarget({ debt, pct, variableBorrowApr });

    return { ...sized, owed: sized.full ? debt : sized.target };
  }

  const sized = repayBySharesTarget({
    debt,
    borrowShares,
    pct,
    variableBorrowApr,
  });

  if (sized.shares <= 0n) {
    throw new ManageError(
      'repayTooSmall',
      'This share of the debt is too small',
    );
  }

  return sized;
};

/**
 * Checks the real execution before the wallet signs it: the service quotes
 * again when it creates it, so it must still repay the target, for no more
 * than the user confirmed.
 */
const assertRepays =
  ({ target, maxPay }: { target: bigint; maxPay: bigint }) =>
  ({ quote, details }: Execution): void => {
    if (
      details.networkFee === undefined ||
      BigInt(quote.minAmountOut) < target ||
      BigInt(quote.amountIn) > maxPay
    ) {
      throw new ManageError(
        'quoteMoved',
        'The repayment moved past what was confirmed; get a new quote',
      );
    }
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
  const { debt, borrowShares } = await readDebt(input);

  if (debt <= 0n) {
    throw new ManageError('nothingOwed', 'This loan has no debt left');
  }

  const sized = sizeRepay({
    debt,
    borrowShares,
    pct,
    variableBorrowApr: borrow.variableBorrowApr,
  });

  const { target, full, owed } = sized;

  const previewed = await previewRepay({
    preview,
    adapter: input.adapter,
    market: input.market,
    borrow,
    origin,
    target,
    owner: ownerOf(position),
    ...('shares' in sized && { shares: sized.shares }),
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

  // Never more than the wallet holds.
  const moved = driftUp(amountIn);
  const maxPay = moved < origin.amount ? moved : origin.amount;

  const appliedShare = full ? 1 : Number(owed) / Number(debt);
  // From the debt just read: the loan's own figure may lag behind the chain.
  const debtUsd =
    debtUsdOf(position, debt, borrow.decimals) ?? position.debtUsd;

  const payUsd =
    quote.amountInUsd === undefined ? NaN : Number(quote.amountInUsd);

  const risk = projectedRisk(
    { ...position, debtUsd },
    full ? 100 : appliedShare * 100,
  );

  return {
    preview: {
      ...previewed,
      preview: {
        ...previewed.preview,
        plan: {
          ...previewed.preview.plan,
          validateExecution: assertRepays({ target, maxPay }),
        },
      },
    },
    figures: {
      pay: {
        amount: amountIn,
        max: maxPay,
        decimals: origin.decimals,
        symbol: origin.symbol,
        ...(Number.isFinite(payUsd) && { usd: payUsd }),
      },
      applied: {
        amount: owed,
        usd: debtUsd * appliedShare,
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

  const { debt } = await readDebt(input);

  // A full repay applies up to `target` (the debt then, plus the buffer).
  if (debt >= figures.target) {
    throw new ManageError(
      'debtChanged',
      'The debt grew past the quoted payoff',
      debtUsdOf(input.position, debt, input.borrow.decimals) ??
        (input.position.debtUsd * Number(debt)) / Number(figures.debt),
    );
  }
};
