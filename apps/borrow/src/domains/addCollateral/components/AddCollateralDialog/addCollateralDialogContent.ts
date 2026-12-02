import { formatAtomic } from '@/domains/loan/utils/loanFormat';
import {
  formatHealth,
  formatLtv,
  formatUsdCents,
} from '@/domains/positions/utils/positionFormat';
import { commonErrorCopy } from '@/domains/manage/components/ManageDialog/errorCopy';
import type { ManageDialogContent } from '@/domains/manage/components/ManageDialog/ManageDialog';
import type { ManageErrorCopy } from '@/domains/manage/components/ManageDialog/errorCopy';

import type { AddCollateralErrorKind } from '../../utils/classifyAddCollateralError';
import type { AddCollateralFigures } from '../../utils/quote';

/** What the Add collateral dialog names, beside its figures. */
export type AddCollateralDialogContext = {
  /** The paid token, as the panel picked it. */
  paySymbol: string;
  collateralSymbol: string;
  /** Such as `Aave V3 Base`. */
  marketName: string;
  /** The chain the wallet pays from, where the deposit's gas is spent. */
  chainName: string;
};

const errorCopy =
  ({ paySymbol, collateralSymbol, chainName }: AddCollateralDialogContext) =>
  (kind: AddCollateralErrorKind): ManageErrorCopy => {
    switch (kind) {
      case 'conversionLiquidity':
        return {
          title: 'Not enough liquidity to convert',
          text: `There is not enough liquidity to convert ${paySymbol} to ${collateralSymbol} at this size. Add ${collateralSymbol} directly or try a smaller amount.`,
          button: 'Edit amount',
          tone: 'error',
        };
      case 'insufficient':
        return {
          title: 'Balance changed',
          text: `Your ${paySymbol} balance no longer covers this amount. Nothing was sent. Lower the amount and try again.`,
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
 * The Add collateral modal's words: its title, the rows of the dry run, the
 * three steps and the done text. One restored after a reload has no
 * figures: no rows, and generic steps.
 */
export const addCollateralDialogContent = (
  figures: AddCollateralFigures | undefined,
  context: AddCollateralDialogContext,
): ManageDialogContent<AddCollateralErrorKind> => {
  const { paySymbol, collateralSymbol, marketName } = context;
  const added = figures
    ? `${formatAtomic(figures.added.amount, figures.added.decimals)} ${figures.added.symbol}`
    : undefined;

  return {
    title: 'Confirm adding collateral',
    description:
      'Your collateral grows as soon as the transaction settles, lowering your LTV.',
    progressLabel: 'Add collateral progress',
    rows: figures && [
      [
        'You pay',
        `${formatAtomic(figures.pay.amount, figures.pay.decimals)} ${figures.pay.symbol}`,
      ],
      [
        'Collateral added (at least)',
        figures.added.usd === undefined
          ? added!
          : `${added!} · ${formatUsdCents(figures.added.usd)}`,
      ],
      ['New LTV', formatLtv(figures.ltv)],
      ['New health', formatHealth(figures.health)],
    ],
    steps: [
      'Sign in your wallet',
      figures?.conversion === false
        ? `Send ${paySymbol}`
        : `Convert ${paySymbol} to ${collateralSymbol}`,
      `Supply ${collateralSymbol} to ${marketName}`,
    ],
    workingNote: `Adding ${collateralSymbol} collateral on ${marketName}. Nothing to do but wait.`,
    done: {
      title: 'Collateral added',
      text:
        added === undefined
          ? 'Your collateral went through. Your loan is safer now.'
          : `At least ${added} added. Your loan is safer now.`,
      button: 'Done',
    },
    errorCopy: errorCopy(context),
  };
};
