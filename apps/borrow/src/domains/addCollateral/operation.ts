import type { ExecutionStatus } from '@aurora-is-near/intents-connect';

import type { ManageOperation } from '@/domains/manage/hooks/useManageFlow';

import {
  addCollateralRecoveryAction,
  classifyAddCollateralError,
} from './utils/classifyAddCollateralError';
import { quoteAddCollateral } from './utils/quote';
import type { AddCollateralErrorKind } from './utils/classifyAddCollateralError';
import type { AddCollateralFigures, AddCollateralInput } from './utils/quote';

/**
 * The pending step each in-flight status is drawn on: signing and the
 * deposit, then the bridge (or conversion), then the supply itself.
 */
const STATUS_STEP: Partial<Record<ExecutionStatus, 0 | 1 | 2>> = {
  CREATED: 0,
  DEPOSIT_PENDING: 0,
  DEPOSIT_PROCESSING: 1,
  OPERATION_PENDING: 2,
  OPERATION_PROCESSING: 2,
};

/** Add collateral, for `useManageFlow`: a bridge-in of the collateral. */
export const addCollateralOperation: ManageOperation<
  AddCollateralInput,
  AddCollateralFigures,
  AddCollateralErrorKind
> = {
  classify: classifyAddCollateralError,
  statusStep: (status) => STATUS_STEP[status],
  recoveryOf: addCollateralRecoveryAction,
  withinTerms: (accepted, fresh) =>
    fresh.pay.amount <= accepted.pay.amount &&
    fresh.added.amount >= accepted.added.amount,
  quote: async (input, runner) => {
    const { preview, figures } = await quoteAddCollateral(input, (plan) =>
      runner.preview(plan),
    );

    return { drive: { kind: 'run', plan: preview.plan }, figures };
  },
};
