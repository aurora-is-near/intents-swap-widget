import { describe, expect, it } from 'vitest';

import { getConfigOverrides } from './get-url-param';

const RECIPIENT = '0x000000000000000000000000000000000000dEaD';

const search = new URLSearchParams({
  'cfg.extraQuoteParameters.sessionId': 'session-1',
  'cfg.extraQuoteParameters.virtualChainRecipient': RECIPIENT,
  'cfg.extraQuoteParameters.virtualChainRefundRecipient': RECIPIENT,
}).toString();

describe('getConfigOverrides', () => {
  it('returns null when no override is present', () => {
    expect(getConfigOverrides('?configId=abc', 'studio.aurora.dev')).toBeNull();
  });

  it('ignores recipient overrides on the production host', () => {
    expect(getConfigOverrides(search, 'studio.aurora.dev')).toEqual({
      extraQuoteParameters: { sessionId: 'session-1' },
    });
  });

  it('ignores recipient overrides on unknown hosts', () => {
    expect(
      getConfigOverrides(
        `?cfg.extraQuoteParameters.virtualChainRecipient=${RECIPIENT}`,
        'example.com',
      ),
    ).toBeNull();
  });

  it.each(['localhost', 'staging-studio.aurora.dev'])(
    'honours recipient overrides on %s',
    (hostname) => {
      expect(getConfigOverrides(search, hostname)).toEqual({
        extraQuoteParameters: {
          sessionId: 'session-1',
          virtualChainRecipient: RECIPIENT,
          virtualChainRefundRecipient: RECIPIENT,
        },
      });
    },
  );
});
