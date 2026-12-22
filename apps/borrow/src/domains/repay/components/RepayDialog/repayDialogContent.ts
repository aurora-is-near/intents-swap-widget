import { formatAtomic } from '@/domains/loan/utils/loanFormat';
import {
  formatHealth,
  formatLtv,
  formatUsdCents,
} from '@/domains/positions/utils/positionFormat';
import { ManageError } from '@/domains/manage/utils/manageError';
import { commonErrorCopy } from '@/domains/manage/components/ManageDialog/errorCopy';
import type { ManageDialogContent } from '@/domains/manage/components/ManageDialog/ManageDialog';
import type { ManageErrorCopy } from '@/domains/manage/components/ManageDialog/errorCopy';

import type { RepayErrorKind } from '../../utils/classifyRepayError';
import type { RepayFigures } from '../../utils/quote';

/** What the repay dialog names, beside its figures. */
export type RepayDialogContext = {
  /** The paid token, as the panel picked it. */
  paySymbol: string;
  debtSymbol: string;
  /** Such as `Aave V3`. */
  marketName: string;
  /** The chain the wallet pays from, where the deposit's gas is spent. */
  chainName: string;
};

const errorCopy =
  ({ paySymbol, debtSymbol, chainName }: RepayDialogContext) =>
  (kind: RepayErrorKind, cause: unknown): ManageErrorCopy => {
    switch (kind) {
      // Web-Repay-DebtChanged.dc.html (the error table's `debt`).
      case 'debtChanged': {
        const payoff =
          cause instanceof ManageError ? cause.payoffUsd : undefined;

        return {
          title: 'Your debt changed',
          text: `Interest accrued while you were signing, so the full payoff is now${
            payoff === undefined
              ? ' higher'
              : ` about ${formatUsdCents(payoff)}`
          }. Review the updated amount.`,
          button: 'Update amount',
          tone: 'error',
        };
      }

      // Web-Repay-NoLiquidity.dc.html (`liq`).
      case 'conversionLiquidity':
        return {
          title: 'Not enough liquidity to convert',
          text: `There is not enough liquidity to convert ${paySymbol} to ${debtSymbol} at this size. Repay with ${debtSymbol} or try a smaller amount.`,
          button: 'Edit amount',
          tone: 'error',
        };
      // No artboard: the deposit artboards' `balance`.
      case 'insufficient':
        return {
          title: 'Balance changed',
          text: `Your ${paySymbol} balance no longer covers this repayment. Nothing was sent. Lower the amount and try again.`,
          button: 'Edit amount',
          tone: 'error',
        };
      case 'nothingOwed':
        return {
          title: 'Nothing left to repay',
          text: 'This loan has no debt left. Its collateral is free to withdraw.',
          button: 'Close',
          tone: 'error',
        };
      // No artboard: a partial repay below one borrow share (Morpho Blue).
      case 'repayTooSmall':
        return {
          title: 'Amount too small',
          text: `This share of the debt is too small to repay. Pick a larger share and try again.`,
          button: 'Edit amount',
          tone: 'error',
        };
      case 'ownerMismatch':
        return {
          title: 'This wallet doesn’t hold the loan',
          text: 'Connect the wallet that opened this loan and try again. Nothing was sent.',
          button: 'Close',
          tone: 'error',
        };
      default:
        return commonErrorCopy(kind, { chainName });
    }
  };

/**
 * The repay modal's words (Web-Position.dc.html's modal config, lines
 * 1459–1464): its title, the rows of the dry run, the three steps and the
 * done text, full or partial. A repay restored after a reload has no
 * figures: no rows, and generic steps.
 */
export const repayDialogContent = (
  figures: RepayFigures | undefined,
  context: RepayDialogContext,
): ManageDialogContent<RepayErrorKind> => {
  const { paySymbol, debtSymbol, marketName } = context;
  const applied = figures ? formatUsdCents(figures.applied.usd) : undefined;

  return {
    title: 'Confirm repayment',
    description: 'Your debt is reduced as soon as the transaction settles.',
    progressLabel: 'Repayment progress',
    rows: figures && [
      [
        'You pay',
        `${formatAtomic(figures.pay.amount, figures.pay.decimals)} ${figures.pay.symbol}`,
      ],
      [
        'You pay (at most)',
        `${formatAtomic(figures.pay.max, figures.pay.decimals)} ${figures.pay.symbol}`,
      ],
      ['Applied to debt', applied!],
      ['New LTV', figures.full ? 'No debt' : formatLtv(figures.ltv)],
      ['New health', formatHealth(figures.health)],
    ],
    steps: [
      'Sign in your wallet',
      figures?.conversion === false
        ? `Approve ${paySymbol}`
        : `Convert ${paySymbol} to ${debtSymbol}`,
      applied === undefined
        ? `Repay ${debtSymbol} to ${marketName}`
        : `Repay ${applied} ${debtSymbol} to ${marketName}`,
    ],
    workingNote: `Repaying your ${debtSymbol} debt on ${marketName}. Nothing to do but wait.`,
    done: figures?.full
      ? {
          title: 'Loan repaid',
          text: 'Your debt is cleared. Collateral is ready to withdraw.',
          button: 'Withdraw collateral',
        }
      : {
          title: 'Repayment sent',
          text:
            applied === undefined
              ? 'Your repayment went through.'
              : `${applied} of debt repaid.`,
          button: 'Done',
        },
    errorCopy: errorCopy(context),
  };
};
