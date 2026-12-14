import type { DeepReadonly } from '@/types/utils';
import type { Context } from '../context';

export const getIsDirectTokenOnNearDeposit = (
  ctx: DeepReadonly<Context>,
): boolean => {
  return !!(
    ctx.sourceToken &&
    ctx.targetToken &&
    ctx.targetToken.isIntent &&
    // A Confidential Intents target is reached only through a 1Click quote.
    !ctx.targetToken.isConfidential &&
    !ctx.sourceToken.isIntent &&
    ctx.targetToken.assetId === ctx.sourceToken.assetId &&
    ctx.targetToken.blockchain === 'near' &&
    ctx.sourceToken.blockchain === 'near'
  );
};
