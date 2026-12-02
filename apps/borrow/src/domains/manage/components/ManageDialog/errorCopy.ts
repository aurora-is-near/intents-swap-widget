import { assertNever } from '@/utils/assertNever';

import type { ManageCommonErrorKind } from '../../flow/types';

/** One error dialog's words. */
export type ManageErrorCopy = {
  title: string;
  text: string;
  /** The primary button, for the kind's own action. */
  button: string;
  /** `warn` is a warning, not an error: the request is still tracked. */
  tone: 'error' | 'warn';
};

/**
 * The words of the error states repay, withdraw and Add collateral share, from the error
 * table every Easy Borrow modal uses (`Web-Repay-*.dc.html`,
 * `Web-WithdrawColl-*.dc.html`, lines 1497–1517): signature rejected, not
 * enough gas, taking longer. The rest have no artboard and follow borrow's.
 */
export const commonErrorCopy = (
  kind: ManageCommonErrorKind,
  { chainName }: { chainName: string },
): ManageErrorCopy => {
  switch (kind) {
    case 'rejected':
      return {
        title: 'Signature rejected',
        text: 'You declined the request in your wallet. Nothing was spent.',
        button: 'Try again',
        tone: 'error',
      };
    case 'depositRejected':
      return {
        title: 'Deposit not sent',
        text: 'You signed the request but declined the deposit transaction in your wallet. Nothing was spent. Send the deposit to continue.',
        button: 'Send deposit again',
        tone: 'error',
      };
    case 'cancelDeclined':
      return {
        title: 'Cancellation declined',
        text: 'An open request from this wallet blocks this one until it is cancelled. Confirm the cancellation in your wallet to go on. Nothing was sent.',
        button: 'Try again',
        tone: 'error',
      };
    case 'busy':
      return {
        title: 'A request is already in progress',
        text: 'A previous borrow, repayment, withdrawal or collateral top-up from this wallet is still on its way. Wait for it to finish before starting a new one; nothing was sent for this one.',
        button: 'Close',
        tone: 'error',
      };
    case 'checkFailed':
      return {
        title: 'Couldn’t check for open requests',
        text: 'We couldn’t check whether another request from this wallet is still on its way, so this one was stopped. Nothing was sent.',
        button: 'Try again',
        tone: 'error',
      };
    case 'walletDisconnected':
      return {
        title: 'Wallet disconnected',
        text: 'Your wallet disconnected before we could confirm the request. It may still be on its way. Reconnect and check it before sending again.',
        button: 'Close',
        tone: 'error',
      };
    case 'noGas':
      return {
        title: 'Not enough gas for the network fee',
        text: `Your wallet doesn’t have enough of ${chainName}’s gas token to cover the network fee. Add some, then start again.`,
        button: 'Close',
        tone: 'error',
      };
    case 'quoteMoved':
      return {
        title: 'Price moved',
        text: 'The rate changed while you were signing. Nothing was spent. Review the new quote.',
        button: 'Refresh quote',
        tone: 'error',
      };
    case 'delayed':
      return {
        title: 'Taking longer than usual',
        text: 'The network is slow right now. Your funds are held safely by the request and will arrive, or be refunded automatically. You can close this window; we keep tracking it.',
        button: 'Close and keep tracking',
        tone: 'warn',
      };
    // No artboard: as borrow says it while the collateral waits. There is no
    // steps-only retry here yet, so it never asks to pay again.
    case 'operationFailed':
      return {
        title: 'The last step failed',
        text: 'Your funds arrived, but the market refused the last step. They were not returned to your wallet: they are held by the account that holds your loan. Don’t send them again.',
        button: 'Close',
        tone: 'error',
      };
    case 'amountTooSmall':
      return {
        title: 'Amount too small',
        text: 'The network fee would take too much of this amount, so nothing was sent. Try a larger amount, or wait until fees are lower.',
        button: 'Close',
        tone: 'error',
      };
    case 'unknown':
      return {
        title: 'Something went wrong',
        text: 'We couldn’t confirm whether the request went through. Check your wallet and your positions before you try again, so you don’t pay twice.',
        button: 'Close',
        tone: 'error',
      };
    default:
      return assertNever(kind, 'manage error kind');
  }
};
