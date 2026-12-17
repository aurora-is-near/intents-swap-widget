import type { ExecutionStatus } from '@aurora-is-near/intents-connect';

import { isNoRoute } from '@/domains/loan/model/routes';
import {
  classifyCommon,
  commonRecoveryAction,
} from '@/domains/manage/utils/classifyCommon';
import type {
  ManageCommonErrorKind,
  ManageRecoveryAction,
} from '@/domains/manage/flow/types';

/** The `ManageError` reasons a repay has its own state for. */
const REPAY_REASONS = [
  'debtChanged',
  'insufficient',
  'nothingOwed',
  'ownerMismatch',
  'repayTooSmall',
] as const;

/**
 * The repay error states: the shared ones, and those of the repay artboards
 * (Web-Repay-DebtChanged, Web-Repay-NoLiquidity.dc.html: the error table's
 * `debt` and `liq`), plus a balance that no longer covers it, a loan with no
 * debt left and a wallet that does not hold the loan.
 */
export type RepayErrorKind =
  | ManageCommonErrorKind
  | (typeof REPAY_REASONS)[number]
  | 'conversionLiquidity';

export const classifyRepayError = (
  error: unknown,
  status: ExecutionStatus | undefined,
): RepayErrorKind =>
  isNoRoute(error)
    ? 'conversionLiquidity'
    : classifyCommon(error, status, REPAY_REASONS);

export const repayRecoveryAction = (
  kind: RepayErrorKind,
): ManageRecoveryAction => {
  switch (kind) {
    case 'debtChanged':
      return 'refresh';
    case 'conversionLiquidity':
    case 'insufficient':
    case 'nothingOwed':
    case 'repayTooSmall':
    case 'ownerMismatch':
      return 'close';
    default:
      return commonRecoveryAction(kind);
  }
};
