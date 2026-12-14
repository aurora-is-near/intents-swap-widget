import {
  createIntentsApi,
  createIntentsSession,
  type IntentsApi,
  type IntentsSession,
  webStorage,
} from '@aurora-is-near/intents-connect';

import { logger } from '@/logger';
import { getIntentsApiBaseUrl } from '@/network';
import type { IntentsAccountType } from '@/types/config';

/**
 * Account types the intents API opens a confidential session for: the auth
 * service accepts `erc191` and `nep413` ownership proofs only.
 */
export const CONFIDENTIAL_ACCOUNT_TYPES: ReadonlyArray<IntentsAccountType> = [
  'evm',
  'near',
];

const getSessionStorage = () => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    // Reading `sessionStorage` throws in some sandboxed iframes.
    return null;
  }
};

type ConfidentialClient = {
  intentsApi: IntentsApi;
  session: IntentsSession;
  /** The last `restore`, so callers can wait for the account it loads. */
  restoring?: { intentsAccountId: string | undefined; done: Promise<void> };
};

let current: (ConfidentialClient & { key: string }) | undefined;

/**
 * The intents API client and user session for an API key: one per page, so
 * every part of the widget shares the session the user signed for.
 *
 * Tokens are kept for the browser tab (`sessionStorage`), so reloading does
 * not ask for another signature, while closing the tab forgets them.
 */
export const getConfidentialClient = (apiKey: string): ConfidentialClient => {
  const baseUrl = getIntentsApiBaseUrl();
  const key = `${baseUrl}|${apiKey}`;

  if (current?.key !== key) {
    const intentsApi = createIntentsApi({ apiKey, baseUrl });

    current = {
      key,
      intentsApi,
      session: createIntentsSession({
        intentsApi,
        storage: webStorage(getSessionStorage(), {
          prefix: 'intents-swap-widget.',
        }),
      }),
    };
  }

  return current;
};

/**
 * Loads the stored session for `intentsAccountId`, once, and resolves when it
 * is known whether there is one. A session already open (or being opened)
 * for that account is left alone.
 */
export const restoreConfidentialSession = (
  client: ConfidentialClient,
  intentsAccountId: string | undefined,
): Promise<void> => {
  // Read the live state, so a sign-in already under way is kept.
  if (client.session.state.intentsAccountId === intentsAccountId) {
    const { restoring } = client;

    return restoring && restoring.intentsAccountId === intentsAccountId
      ? restoring.done
      : Promise.resolve();
  }

  const done = client.session.restore(intentsAccountId).catch((error) => {
    logger.warn('Unable to restore the confidential session', error);
  });

  client.restoring = { intentsAccountId, done };

  return done;
};

/**
 * A valid access token for `intentsAccountId`'s confidential session, or
 * `undefined` when the user has not signed in for that account or the
 * session could not be refreshed (so they need to sign in again).
 */
export const getConfidentialAccessToken = async (
  apiKey: string | undefined,
  intentsAccountId: string | undefined,
): Promise<string | undefined> => {
  if (!apiKey || !intentsAccountId) {
    return undefined;
  }

  const { session } = getConfidentialClient(apiKey);

  if (
    session.state.status !== 'authorized' ||
    session.state.intentsAccountId !== intentsAccountId
  ) {
    return undefined;
  }

  try {
    return await session.getAccessToken();
  } catch (error) {
    logger.warn('Unable to refresh the confidential session', error);

    return undefined;
  }
};

/** `Authorization` header for a call on the user's confidential account. */
export const bearerHeaders = (accessToken: string | undefined) =>
  accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
