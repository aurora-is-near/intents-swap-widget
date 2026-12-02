import {
  deriveExecutionRecovery,
  GuardError,
} from '@aurora-is-near/intents-connect';
import type { ExecutionStatus } from '@aurora-is-near/intents-connect';

import { assertNever } from '@/utils/assertNever';
import { classifyBorrowError } from '@/domains/borrow/utils/classifyBorrowError';

import { ManageError } from './manageError';
import type {
  ManageCommonErrorKind,
  ManageRecoveryAction,
} from '../flow/types';
import type { ManageErrorReason } from './manageError';

/**
 * A failure as an error state. A `ManageError` is its own reason where the
 * operation has a state for it (`own`) or every operation does; any other,
 * such as a fee that could not be estimated, explains nothing to the user and
 * reads as `unknown`. Steps that failed on-chain and a fee too high for the
 * amount have their own states. The rest go by borrow's rules (`classifyBorrowError`),
 * where those only a borrow step fails with read as `unknown`.
 */
export const classifyCommon = <Own extends ManageErrorReason = never>(
  error: unknown,
  status: ExecutionStatus | undefined,
  own: readonly Own[] = [],
): Own | ManageCommonErrorKind => {
  if (error instanceof ManageError) {
    const { reason } = error;

    return reason === 'noGas' || reason === 'quoteMoved'
      ? reason
      : (own.find((kind) => kind === reason) ?? 'unknown');
  }

  if (status === 'OPERATION_FAILED') {
    return 'operationFailed';
  }

  if (error instanceof GuardError && error.code === 'FEE_EXCEEDS_AMOUNT') {
    return 'amountTooSmall';
  }

  const kind = classifyBorrowError(error, deriveExecutionRecovery(error), {
    status,
  });

  return kind === 'priceMoved' ||
    kind === 'noLiquidity' ||
    kind === 'pairUnsupported'
    ? 'unknown'
    : kind;
};

/**
 * What each shared error state's button does. `noGas` closes: a retry would
 * reuse the balances read before the top-up.
 */
export const commonRecoveryAction = (
  kind: ManageCommonErrorKind,
): ManageRecoveryAction => {
  switch (kind) {
    case 'rejected':
    case 'depositRejected':
    case 'cancelDeclined':
    case 'checkFailed':
      return 'retry';
    case 'quoteMoved':
      return 'refresh';
    case 'busy':
    case 'noGas':
    case 'walletDisconnected':
    case 'delayed':
    case 'operationFailed':
    case 'amountTooSmall':
    case 'unknown':
      return 'close';
    default:
      return assertNever(kind, 'manage error kind');
  }
};
