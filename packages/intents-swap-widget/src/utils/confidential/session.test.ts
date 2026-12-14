/* eslint-disable import/order */

// Mock the network boundary first: it breaks the config ↔ network import cycle.
import '../../tests/mock-axios-requests';

import type {
  IntentsSession,
  IntentsSessionState,
} from '@aurora-is-near/intents-connect';

import { logger } from '@/logger';

import {
  getConfidentialAccessToken,
  getConfidentialClient,
  restoreConfidentialSession,
} from './session';

const fakeClient = (state: IntentsSessionState) => {
  const restore = jest.fn(async (intentsAccountId: string | undefined) => {
    state.intentsAccountId = intentsAccountId;
  });

  return {
    restore,
    client: {
      intentsApi: {} as never,
      session: { state, restore } as unknown as IntentsSession,
    },
  };
};

describe('restoreConfidentialSession', () => {
  it('restores an account once, however many callers ask', async () => {
    const { client, restore } = fakeClient({ status: 'anonymous' });

    await Promise.all([
      restoreConfidentialSession(client, 'alice.near'),
      restoreConfidentialSession(client, 'alice.near'),
    ]);

    expect(restore).toHaveBeenCalledTimes(1);
    expect(restore).toHaveBeenCalledWith('alice.near');
  });

  it('leaves a session already open for the account alone', async () => {
    const { client, restore } = fakeClient({
      status: 'authorizing',
      intentsAccountId: 'alice.near',
    });

    await restoreConfidentialSession(client, 'alice.near');

    expect(restore).not.toHaveBeenCalled();
  });

  it('restores again after switching to another account and back', async () => {
    const { client, restore } = fakeClient({ status: 'anonymous' });

    await restoreConfidentialSession(client, 'alice.near');
    await restoreConfidentialSession(client, 'bob.near');
    await restoreConfidentialSession(client, 'alice.near');

    expect(restore).toHaveBeenCalledTimes(3);
  });
});

describe('getConfidentialAccessToken', () => {
  it('reports no token when the session cannot be refreshed', async () => {
    const { session } = getConfidentialClient('test-key');

    Object.assign(session.state, {
      status: 'authorized',
      intentsAccountId: 'alice.near',
    });
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => {});

    jest
      .spyOn(session, 'getAccessToken')
      .mockRejectedValue(new Error('refresh rejected'));

    await expect(
      getConfidentialAccessToken('test-key', 'alice.near'),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
