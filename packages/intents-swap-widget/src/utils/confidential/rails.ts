type Rail = 'INTENTS' | 'CONFIDENTIAL_INTENTS';

/**
 * Moves a quote's deposit, refund or recipient type onto Confidential
 * Intents when the token it is for is held there. Only an `INTENTS` type
 * moves: one on a chain stays where it is.
 */
export const toConfidentialRail = <T extends string>(
  type: T,
  isConfidential: boolean,
): T | Rail =>
  isConfidential && type === 'INTENTS' ? 'CONFIDENTIAL_INTENTS' : type;
