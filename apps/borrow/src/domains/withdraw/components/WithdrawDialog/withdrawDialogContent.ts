import { formatAtomic } from '@/domains/loan/utils/loanFormat';
import { formatAddress } from '@/utils/formatAddress';
import { commonErrorCopy } from '@/domains/manage/components/ManageDialog/errorCopy';
import type { ManageDialogContent } from '@/domains/manage/components/ManageDialog/ManageDialog';

import type { WithdrawErrorKind } from '../../operation';
import type { WithdrawFigures } from '../../utils/prepare';

/** What the withdraw dialog names. */
export type WithdrawDialogContext = {
  /** The collateral as shown on the loan, such as `0.25 WETH`. */
  amountLabel: string;
  /** Such as `Aave V3`. */
  marketName: string;
  chainName: string;
  /** "your wallet 0x7a3f…9c21", or the address typed. */
  recipientLabel: string;
};

/**
 * The withdraw modal's words (Web-Position.dc.html's modal config, lines
 * 1470–1474): the amount, where from and to whom, the three steps, and the
 * done text. The service's fee comes out of the collateral it releases, so
 * the payout is always named as less that fee.
 */
export const withdrawDialogContent = (
  figures: WithdrawFigures | undefined,
  { amountLabel, marketName, chainName, recipientLabel }: WithdrawDialogContext,
): ManageDialogContent<WithdrawErrorKind> => {
  const amount = figures
    ? `${formatAtomic(figures.amount, figures.decimals)} ${figures.symbol}`
    : amountLabel;

  const to = figures ? formatAddress(figures.recipient) : recipientLabel;

  return {
    title: 'Withdraw collateral',
    description:
      'The loan is repaid, so the full amount is free to leave the market.',
    progressLabel: 'Withdrawal progress',
    rows: figures && [
      ['Amount', amount],
      ['From', `${marketName} · ${chainName}`],
      ['Recipient', recipientLabel],
      ['Network fee', 'Taken from the amount'],
    ],
    steps: [
      'Sign in your wallet',
      `Withdraw ${amount} from ${marketName}`,
      `Send ${amount}, less the network fee, to ${to}`,
    ],
    workingNote: `Withdrawing your collateral from ${marketName} and sending it on. Nothing to do but wait.`,
    done: {
      title: 'Collateral withdrawn',
      text: `${amount}, less the network fee, is on its way to ${recipientLabel}.`,
      button: 'Done',
    },
    errorCopy: (kind) => {
      switch (kind) {
        case 'debtRemaining':
          return {
            title: 'Debt still owed',
            text: 'This loan still has debt on-chain, so its collateral can’t leave the market yet. Repay it in full first. Nothing was sent.',
            button: 'Close',
            tone: 'error',
          };
        case 'nothingSupplied':
          return {
            title: 'Nothing left to withdraw',
            text: 'No collateral is supplied in this market any more. It may have been withdrawn already.',
            button: 'Close',
            tone: 'error',
          };
        case 'ownerMismatch':
          return {
            title: 'This wallet doesn’t hold the loan',
            text: 'Connect the wallet that opened this loan and try again. Nothing was sent.',
            button: 'Close',
            tone: 'error',
          };
        // The whole collateral is withdrawn, so there is no larger amount.
        case 'amountTooSmall':
          return {
            title: 'Too little for the network fee',
            text: 'The network fee would take more than 5% of this collateral, so the withdrawal was stopped. Nothing was sent. Try again when fees are lower.',
            button: 'Close',
            tone: 'error',
          };
        case 'operationFailed':
          return {
            title: 'Withdrawal failed',
            text: `The withdrawal failed on-chain. Your collateral is still in ${marketName}, or held by the account that holds your loan.`,
            button: 'Close',
            tone: 'error',
          };
        default:
          return commonErrorCopy(kind, { chainName });
      }
    },
  };
};
