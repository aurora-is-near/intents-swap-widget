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

/** The `ManageError` reasons Add collateral has its own state for. */
const ADD_COLLATERAL_REASONS = ['insufficient', 'ownerMismatch'] as const;

/**
 * The Add collateral error states: the shared ones, plus a balance that
 * doesn't cover it, no 1Click route into the collateral, and a wallet that
 * does not hold the loan.
 */
export type AddCollateralErrorKind =
  | ManageCommonErrorKind
  | (typeof ADD_COLLATERAL_REASONS)[number]
  | 'conversionLiquidity';

export const classifyAddCollateralError = (
  error: unknown,
  status: ExecutionStatus | undefined,
): AddCollateralErrorKind =>
  isNoRoute(error)
    ? 'conversionLiquidity'
    : classifyCommon(error, status, ADD_COLLATERAL_REASONS);

export const addCollateralRecoveryAction = (
  kind: AddCollateralErrorKind,
): ManageRecoveryAction => {
  switch (kind) {
    case 'conversionLiquidity':
    case 'insufficient':
    case 'ownerMismatch':
      return 'close';
    default:
      return commonRecoveryAction(kind);
  }
};
