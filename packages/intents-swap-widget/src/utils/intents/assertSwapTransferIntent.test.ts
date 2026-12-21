import type { PreparedIntent } from '@/types/intents';

import {
  assertSwapTransferIntent,
  type SwapTransferExpectation,
} from './assertSwapTransferIntent';

const SIGNER = '0xca67c1bb3fd69857e5edaf6aa1c65371bf46a464';
const DEPOSIT = 'deposit.near';
const TOKEN = 'nep141:wrap.near';
const NOW = Date.parse('2026-01-01T00:00:00.000Z');

type MessageFields = {
  signer?: unknown;
  verifyingContract?: unknown;
  deadline?: unknown;
  intents?: unknown[];
};

const BASE_MESSAGE = {
  signer_id: SIGNER,
  verifying_contract: 'intents.near',
  deadline: '2026-01-01T00:05:00.000Z',
  nonce: 'AAAA',
  intents: [
    { intent: 'transfer', receiver_id: DEPOSIT, tokens: { [TOKEN]: '1000' } },
  ],
};

// A field set to `undefined` is left out of the message.
const message = (fields: MessageFields = {}) =>
  JSON.stringify({
    ...BASE_MESSAGE,
    ...('signer' in fields && { signer_id: fields.signer }),
    ...('verifyingContract' in fields && {
      verifying_contract: fields.verifyingContract,
    }),
    ...('deadline' in fields && { deadline: fields.deadline }),
    ...('intents' in fields && { intents: fields.intents }),
  });

const erc191 = (payload: string): PreparedIntent => ({
  standard: 'erc191',
  payload,
});

const expected = (
  overrides: Partial<SwapTransferExpectation> = {},
): SwapTransferExpectation => ({
  signerId: SIGNER,
  depositAddress: DEPOSIT,
  tokenId: TOKEN,
  amount: '1000',
  isConfidential: false,
  now: NOW,
  ...overrides,
});

describe('assertSwapTransferIntent', () => {
  it('accepts one transfer of the quoted amount to the deposit address', () => {
    expect(() =>
      assertSwapTransferIntent(erc191(message()), expected()),
    ).not.toThrow();
  });

  it('accepts a matching NEP-413 payload', () => {
    const prepared: PreparedIntent = {
      standard: 'nep413',
      payload: {
        message: message({ verifyingContract: undefined }),
        nonce: 'AAAA',
        recipient: 'intents.near',
      },
    };

    expect(() => assertSwapTransferIntent(prepared, expected())).not.toThrow();
  });

  it('refuses a NEP-413 payload for another contract', () => {
    const prepared: PreparedIntent = {
      standard: 'nep413',
      payload: {
        message: message({ verifyingContract: undefined }),
        nonce: 'AAAA',
        recipient: 'evil.near',
      },
    };

    expect(() => assertSwapTransferIntent(prepared, expected())).toThrow(
      'does not match the quote',
    );
  });

  it.each([
    ['payload is not JSON', 'not json'],
    ['signer differs', message({ signer: 'someone.near' })],
    ['verifying contract differs', message({ verifyingContract: 'x.near' })],
    [
      'verifying contract is missing',
      message({ verifyingContract: undefined }),
    ],
    ['deadline is missing', message({ deadline: undefined })],
    [
      'deadline is too far ahead',
      message({ deadline: '2026-01-03T00:00:00Z' }),
    ],
    [
      'receiver differs',
      message({
        intents: [
          {
            intent: 'transfer',
            receiver_id: 'attacker.near',
            tokens: { [TOKEN]: '1000' },
          },
        ],
      }),
    ],
    [
      'amount differs',
      message({
        intents: [
          {
            intent: 'transfer',
            receiver_id: DEPOSIT,
            tokens: { [TOKEN]: '1000000' },
          },
        ],
      }),
    ],
    [
      'token differs',
      message({
        intents: [
          {
            intent: 'transfer',
            receiver_id: DEPOSIT,
            tokens: { 'nep141:usdt.tether-token.near': '1000' },
          },
        ],
      }),
    ],
    [
      'an extra token is moved',
      message({
        intents: [
          {
            intent: 'transfer',
            receiver_id: DEPOSIT,
            tokens: { [TOKEN]: '1000', 'nep141:other.near': '1' },
          },
        ],
      }),
    ],
    [
      'an extra intent is added',
      message({
        intents: [
          {
            intent: 'transfer',
            receiver_id: DEPOSIT,
            tokens: { [TOKEN]: '1000' },
          },
          { intent: 'ft_withdraw', token: 'wrap.near', receiver_id: 'x.near' },
        ],
      }),
    ],
    ['there is no intent', message({ intents: [] })],
  ])('refuses the intent when the %s', (_, payload) => {
    expect(() => assertSwapTransferIntent(erc191(payload), expected())).toThrow(
      'does not match the quote',
    );
  });

  describe('on Confidential Intents', () => {
    const confidential = expected({ isConfidential: true });

    it('accepts transfers to the deposit address', () => {
      expect(() =>
        assertSwapTransferIntent(
          erc191(message({ verifyingContract: 'other.near' })),
          confidential,
        ),
      ).not.toThrow();
    });

    it('refuses a transfer to another receiver', () => {
      const payload = message({
        intents: [
          {
            intent: 'transfer',
            receiver_id: 'attacker.near',
            tokens: { [TOKEN]: '1000' },
          },
        ],
      });

      expect(() =>
        assertSwapTransferIntent(erc191(payload), confidential),
      ).toThrow('does not match the quote');
    });

    it('refuses an intent that adds a key to the account', () => {
      const payload = message({
        intents: [
          {
            intent: 'transfer',
            receiver_id: DEPOSIT,
            tokens: { [TOKEN]: '1000' },
          },
          { intent: 'add_public_key', public_key: 'ed25519:Key' },
        ],
      });

      expect(() =>
        assertSwapTransferIntent(erc191(payload), confidential),
      ).toThrow('does not match the quote');
    });

    it('refuses another signer', () => {
      expect(() =>
        assertSwapTransferIntent(
          erc191(message({ signer: 'someone.near' })),
          confidential,
        ),
      ).toThrow('does not match the quote');
    });
  });
});
