import type { Context } from '@/machine/context';
import type { SwapConfidentialMode, Token } from '@/types';

export type ConfidentialModeSetPayload = SwapConfidentialMode;

// Confidential Intents is only offered in confidential mode, so leaving it
// moves a selected confidential token to its NEAR Intents counterpart.
const toPublic = <T extends Token | undefined>(token: T): T =>
  token?.isConfidential ? { ...token, isConfidential: false } : token;

export const confidentialModeSet = (
  ctx: Context,
  payload: ConfidentialModeSetPayload,
): void => {
  ctx.confidentialMode = payload;

  if (payload === 'public') {
    ctx.sourceToken = toPublic(ctx.sourceToken);
    ctx.targetToken = toPublic(ctx.targetToken);

    // A move between the two accounts (confidential X → NEAR Intents X)
    // would become X → X, so the target is cleared for the user to choose.
    if (
      ctx.sourceToken &&
      ctx.targetToken &&
      ctx.sourceToken.assetId === ctx.targetToken.assetId &&
      ctx.sourceToken.isIntent === ctx.targetToken.isIntent &&
      ctx.sourceToken.blockchain === ctx.targetToken.blockchain
    ) {
      ctx.targetToken = undefined;
      ctx.targetTokenAmount = '';
    }
  }
};
