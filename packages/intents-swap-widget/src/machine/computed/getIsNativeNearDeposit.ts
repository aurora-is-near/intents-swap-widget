import type { DeepReadonly } from '@/types/utils';
import { NATIVE_NEAR_DUMB_ASSET_ID, WNEAR_ASSET_ID } from '@/constants/tokens';
import type { Context } from '../context';

export const getIsNativeNearDeposit = (ctx: DeepReadonly<Context>): boolean => {
  return !!(
    ctx.sourceToken &&
    ctx.targetToken &&
    ctx.targetToken.isIntent &&
    // A Confidential Intents target is reached only through a 1Click quote.
    !ctx.targetToken.isConfidential &&
    !ctx.sourceToken.isIntent &&
    ctx.sourceToken?.assetId === NATIVE_NEAR_DUMB_ASSET_ID &&
    ctx.targetToken?.assetId === WNEAR_ASSET_ID
  );
};
