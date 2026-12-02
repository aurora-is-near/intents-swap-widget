import type { ExecutionStatus } from '@aurora-is-near/intents-connect';

import type { ManageOperation } from '@/domains/manage/hooks/useManageFlow';

import {
  classifyRepayError,
  repayRecoveryAction,
} from './utils/classifyRepayError';
import { precheckRepay, quoteRepay } from './utils/quote';
import type { RepayErrorKind } from './utils/classifyRepayError';
import type { RepayFigures, RepayInput } from './utils/quote';

/**
 * The pending step each in-flight status is drawn on: signing and the
 * deposit, then the bridge (or conversion), then the repay itself.
 */
const STATUS_STEP: Partial<Record<ExecutionStatus, 0 | 1 | 2>> = {
  CREATED: 0,
  DEPOSIT_PENDING: 0,
  DEPOSIT_PROCESSING: 1,
  OPERATION_PENDING: 2,
  OPERATION_PROCESSING: 2,
};

/** A repay, for `useManageFlow`: a bridge-in of the debt token. */
export const repayOperation: ManageOperation<
  RepayInput,
  RepayFigures,
  RepayErrorKind
> = {
  classify: classifyRepayError,
  statusStep: (status) => STATUS_STEP[status],
  recoveryOf: repayRecoveryAction,
  withinTerms: (accepted, fresh) =>
    fresh.pay.amount <= accepted.pay.amount &&
    fresh.pay.max <= accepted.pay.max &&
    fresh.target >= accepted.target,
  quote: async (input, runner) => {
    const { preview, figures } = await quoteRepay(input, (plan) =>
      runner.preview(plan),
    );

    return { drive: { kind: 'run', plan: preview.preview.plan }, figures };
  },
  precheck: (input, quoted) => precheckRepay(input, quoted.figures),
};
