/* eslint-disable import/order */

// Mock the network boundary first: it breaks the config ↔ network import cycle.
import '../../tests/mock-axios-requests';

import { decodeNonce } from '@aurora-is-near/intents-connect';

import { buildOwnershipIntent } from './signOwnershipProof';

const SIGNER = '0xca67c1bb3fd69857e5edaf6aa1c65371bf46a464';
const SALT = new Uint8Array([1, 2, 3, 4]);
const NOW = Date.UTC(2026, 0, 1);
const FIVE_MINUTES_NS = BigInt(5 * 60_000) * 1_000_000n;

describe('buildOwnershipIntent', () => {
  it('builds an empty erc191 intent for the signer', () => {
    const intent = buildOwnershipIntent({
      standard: 'erc191',
      signerId: SIGNER,
      salt: SALT,
      now: NOW,
    });

    if (intent.standard !== 'erc191') {
      throw new Error('expected erc191');
    }

    const payload = JSON.parse(intent.payload) as Record<string, unknown>;

    expect(payload).toMatchObject({
      signer_id: SIGNER,
      verifying_contract: 'intents.near',
      deadline: new Date(NOW + 5 * 60_000).toISOString(),
      intents: [],
    });

    const nonce = decodeNonce(payload.nonce as string);

    expect(nonce.salt).toEqual(SALT);
    expect(nonce.startTimeNs).toBe(BigInt(NOW) * 1_000_000n);
    expect(nonce.deadlineNs - nonce.startTimeNs).toBe(FIVE_MINUTES_NS);
  });

  it('puts the nonce and contract in the NEP-413 envelope', () => {
    const intent = buildOwnershipIntent({
      standard: 'nep413',
      signerId: 'alice.near',
      salt: SALT,
      now: NOW,
    });

    if (intent.standard !== 'nep413') {
      throw new Error('expected nep413');
    }

    expect(intent.payload.recipient).toBe('intents.near');
    expect(JSON.parse(intent.payload.message)).toEqual({
      deadline: new Date(NOW + 5 * 60_000).toISOString(),
      intents: [],
      signer_id: 'alice.near',
    });
    expect(decodeNonce(intent.payload.nonce).salt).toEqual(SALT);
  });

  it('refuses a standard the auth service cannot verify', () => {
    expect(() =>
      buildOwnershipIntent({
        standard: 'webauthn',
        signerId: SIGNER,
        salt: SALT,
        now: NOW,
      }),
    ).toThrow(/webauthn/);
  });
});
