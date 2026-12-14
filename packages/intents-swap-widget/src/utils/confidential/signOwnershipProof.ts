import {
  buildIntentPayload,
  buildNep413Message,
  createTimestampedNonceBytes,
  encodeNonce,
  getCurrentSalt,
  INTENTS_CONTRACT,
  OWNERSHIP_PROOF_TTL_MS,
  type OwnershipProof,
} from '@aurora-is-near/intents-connect';

import { WidgetError } from '@/errors';
import type { PreparedIntent } from '@/types/intents';
import type { PreparedIntentSigner } from '@/utils/intents/signers/types';

type Args = {
  signer: PreparedIntentSigner;
  /** The intents account the proof is for. */
  signerId: string;
  /** NEAR RPCs for `intents.near`'s `current_salt`. */
  rpcUrls: readonly string[];
  /** Clock, for tests. */
  now?: () => number;
};

/**
 * The empty intent the user signs to prove they own `signerId` — one wallet
 * prompt that moves nothing. The intents API exchanges it for a session.
 */
export const buildOwnershipIntent = ({
  standard,
  signerId,
  salt,
  now,
}: {
  standard: PreparedIntentSigner['standard'];
  signerId: string;
  salt: Uint8Array;
  now: number;
}): PreparedIntent => {
  const start = new Date(now);
  const deadline = new Date(now + OWNERSHIP_PROOF_TTL_MS);
  const nonce = encodeNonce(salt, deadline, createTimestampedNonceBytes(start));

  switch (standard) {
    case 'erc191':
    case 'raw_ed25519':
      return {
        standard,
        payload: buildIntentPayload({ signerId, deadline, nonce }),
      };

    case 'nep413':
      return {
        standard,
        payload: {
          message: buildNep413Message({ signerId, deadline }),
          nonce,
          recipient: INTENTS_CONTRACT,
        },
      };

    default:
      throw new WidgetError(
        `Confidential balances can't be unlocked with a ${standard} wallet`,
      );
  }
};

export const signOwnershipProof = async ({
  signer,
  signerId,
  rpcUrls,
  now = Date.now,
}: Args): Promise<OwnershipProof> => {
  const salt = await getCurrentSalt({ rpcUrls, now });
  const intent = buildOwnershipIntent({
    standard: signer.standard,
    signerId,
    salt,
    now: now(),
  });

  // The signers return the `MultiPayload` intents.near verifies, which is the
  // shape an ownership proof takes.
  return (await signer.signIntent(intent)) as OwnershipProof;
};
