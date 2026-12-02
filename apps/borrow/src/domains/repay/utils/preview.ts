import type {
  ExecutionPlan,
  ExecutionPreview,
} from '@aurora-is-near/intents-connect';

import { ManageError } from '@/domains/manage/utils/manageError';

import { buildRepayPlan } from './plan';
import type { RepayPlanInput } from './plan';
import type { RepayParams } from './recipe';

/**
 * The dry run of a repay, in two passes: under the placeholder fee strategy
 * `{MIN_AMOUNT_OUT}` (what the steps repay) is what arrives after the
 * service's fee, which is charged in the debt token. So the first pass asks
 * for the target to learn the fee (`details.networkFee`), and the second asks
 * for the target plus that fee and a reserve, so at least the target is
 * repaid.
 */

/** Headroom over the measured fee, in basis points (20%). */
const REPAY_FEE_RESERVE_BPS = 2_000n;

/** `useExecution().preview`, narrowed to a repay plan. */
export type PreviewRepayPlan = (
  plan: ExecutionPlan<RepayParams>,
) => Promise<ExecutionPreview<RepayParams>>;

export type RepayPreview = {
  /** The final dry run. Hand `preview.plan` to `run()` as it is. */
  preview: ExecutionPreview<RepayParams>;
  /** What the repay must at least apply, debt-token atomic units. */
  target: bigint;
  /** What 1Click is asked to deliver, the fee included. */
  requested: bigint;
};

export const previewRepay = async ({
  preview,
  target,
  owner,
  ...planInput
}: Omit<RepayPlanInput, 'amount'> & {
  preview: PreviewRepayPlan;
  target: bigint;
  /** The loan's owner, lowercase: the intermediary the steps run as. */
  owner: string;
}): Promise<RepayPreview> => {
  const first = await preview(buildRepayPlan({ ...planInput, amount: target }));
  const fee = first.execution.details.networkFee;

  if (fee === undefined) {
    throw new ManageError(
      'feeNotEstimated',
      'The service could not estimate its fee; get a new quote',
    );
  }

  const withFee = BigInt(fee) * (10_000n + REPAY_FEE_RESERVE_BPS);
  const requested = target + (withFee + 9_999n) / 10_000n;
  const final = await preview(
    buildRepayPlan({ ...planInput, amount: requested }),
  );

  if (BigInt(final.execution.quote.minAmountOut) < target) {
    throw new ManageError(
      'quoteMoved',
      'The quote moved while preparing the repayment; get a new quote',
    );
  }

  const intermediary = final.plan.prepared?.intermediary;

  if (intermediary !== undefined && intermediary.toLowerCase() !== owner) {
    throw new ManageError(
      'ownerMismatch',
      'This wallet does not hold the loan',
    );
  }

  return { preview: final, target, requested };
};
