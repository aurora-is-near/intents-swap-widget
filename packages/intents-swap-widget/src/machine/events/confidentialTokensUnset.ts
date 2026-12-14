import type { Context } from '@/machine/context';

/**
 * Clears selected confidential tokens once Confidential Intents is no longer
 * available (e.g. the user connected a wallet that can't sign in to it). They
 * are cleared rather than swapped for their public counterpart, so the user's
 * public funds are never used without them choosing so.
 */
export const confidentialTokensUnset = (ctx: Context): void => {
  if (ctx.sourceToken?.isConfidential) {
    ctx.sourceToken = undefined;
  }

  if (ctx.targetToken?.isConfidential) {
    ctx.targetToken = undefined;
    ctx.targetTokenAmount = '';
  }
};
