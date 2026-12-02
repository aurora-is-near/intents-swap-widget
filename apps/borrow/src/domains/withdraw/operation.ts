import type { ExecutionStatus } from '@aurora-is-near/intents-connect';

import {
  classifyCommon,
  commonRecoveryAction,
} from '@/domains/manage/utils/classifyCommon';
import type { ManageCommonErrorKind } from '@/domains/manage/flow/types';
import type { ManageOperation } from '@/domains/manage/hooks/useManageFlow';

import { prepareWithdraw } from './utils/prepare';
import type { WithdrawFigures, WithdrawInput } from './utils/prepare';

/** The `ManageError` reasons a withdraw has its own state for. */
const WITHDRAW_REASONS = [
  'debtRemaining',
  'nothingSupplied',
  'ownerMismatch',
] as const;

/** The withdraw error states: the shared ones and its own pre-checks. */
export type WithdrawErrorKind =
  | ManageCommonErrorKind
  | (typeof WITHDRAW_REASONS)[number];

/**
 * The pending step each status is drawn on: signing, the withdraw from the
 * market, then 1Click paying it out. Which of the last two an
 * `OPERATION_PROCESSING` execution is in can't be told; it is drawn on the
 * payout, the step it ends with.
 */
const STATUS_STEP: Partial<Record<ExecutionStatus, 0 | 1 | 2>> = {
  CREATED: 0,
  OPERATION_PENDING: 1,
  OPERATION_PROCESSING: 2,
};

/** A withdraw, for `useManageFlow`: an out-operation, no deposit leg. */
export const withdrawOperation: ManageOperation<
  WithdrawInput,
  WithdrawFigures,
  WithdrawErrorKind
> = {
  classify: (error, status) => classifyCommon(error, status, WITHDRAW_REASONS),
  statusStep: (status) => STATUS_STEP[status],
  recoveryOf: (kind) =>
    kind === 'debtRemaining' ||
    kind === 'nothingSupplied' ||
    kind === 'ownerMismatch'
      ? 'close'
      : commonRecoveryAction(kind),
  // The recipient is the input's, the same on a retry.
  withinTerms: (accepted, fresh) => fresh.amount >= accepted.amount,
  quote: async (input) => {
    const { plan, figures } = await prepareWithdraw(input);

    return { drive: { kind: 'runOut', plan }, figures };
  },
};
