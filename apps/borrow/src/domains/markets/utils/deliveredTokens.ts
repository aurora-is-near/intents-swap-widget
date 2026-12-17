import type {
  IntentsConnectApi,
  SupportedToken,
} from '@aurora-is-near/intents-connect';

/** The Intents Connect call a market's delivered tokens need. */
export type SupportedTokensApi = Pick<IntentsConnectApi, 'listSupportedTokens'>;

/**
 * The tokens 1Click can deliver (`out` of the `inOperation` flow). A failed
 * call rejects, and so does a reply without the list: a market is never shown
 * as empty because the list could not be read.
 */
export const listDeliveredTokens = async (
  api: SupportedTokensApi,
): Promise<SupportedToken[]> => {
  const { out } = await api.listSupportedTokens('inOperation');

  if (!Array.isArray(out)) {
    throw new Error('Intents Connect: supported tokens reply has no `out`');
  }

  return out;
};
