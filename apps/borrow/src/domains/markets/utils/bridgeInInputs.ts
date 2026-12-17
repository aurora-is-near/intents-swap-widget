import { BACKEND_PLACEHOLDERS } from '@aurora-is-near/intents-connect';
import type { StepContext } from '@aurora-is-near/intents-connect';

/**
 * A bridge-in's amount inputs: the bridged asset and amount, which the action
 * needs for its quote though the runner keeps its own and takes only the
 * steps. Those steps spend `{MIN_AMOUNT_OUT}`, which only the placeholder fee
 * strategy (the default) substitutes; under `threeRound` the runner's concrete
 * amounts would never reach them, so that fails here. `amountParam` is the
 * recipe param `amount` comes from, for the error.
 */
export const bridgeInInputs = (
  action: 'borrow' | 'repay' | 'supply',
  ctx: StepContext,
  { originAsset, amount }: { originAsset?: string; amount?: string },
  amountParam = 'amount',
) => {
  if (ctx.amount !== BACKEND_PLACEHOLDERS.minAmountOut) {
    throw new Error(
      `the ${action} action spends ${BACKEND_PLACEHOLDERS.minAmountOut} on bridge-in; plan it with the placeholder fee strategy`,
    );
  }

  if (originAsset === undefined || amount === undefined) {
    throw new Error(
      `a bridge-in ${action} needs params.originAsset and params.${amountParam}`,
    );
  }

  return { originAsset, amount };
};
