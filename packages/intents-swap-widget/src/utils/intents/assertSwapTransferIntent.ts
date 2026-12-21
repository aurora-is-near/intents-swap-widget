import { INTENTS_CONTRACT } from '@/constants/intents';
import type { PreparedIntent } from '@/types/intents';

/** What the intent funding the accepted quote must do. */
export type SwapTransferExpectation = {
  /** The user's intents account, which signs and pays. */
  signerId: string;
  /** The accepted quote's deposit address. */
  depositAddress: string;
  /** The source token's asset ID, e.g. `nep141:wrap.near`. */
  tokenId: string;
  /** The accepted quote's `amountIn`, in the smallest unit. */
  amount: string;
  /** Whether the funds move on Confidential Intents. */
  isConfidential: boolean;
  /** For tests. */
  now?: number;
};

// An intent funding a swap is signed and submitted straight away, so its
// deadline has no reason to be far out.
const MAX_DEADLINE_MS = 24 * 60 * 60 * 1000;

// Intents that change who controls the account: never part of a swap.
const ACCOUNT_CONTROL_INTENTS = [
  'add_public_key',
  'remove_public_key',
  'set_auth_by_predecessor_id',
  'auth_call',
];

type IntentEntry = {
  intent?: unknown;
  receiver_id?: unknown;
  tokens?: unknown;
};

type IntentMessage = {
  signer_id?: unknown;
  verifying_contract?: unknown;
  deadline?: unknown;
  intents?: unknown;
};

const mismatch = (reason: string) =>
  new Error(`The intent to sign does not match the quote: ${reason}`);

/**
 * Throws unless the intent prepared by the fee service moves exactly the
 * quote's `amountIn` of the source token from the user's account to the
 * quote's deposit address, and nothing else. Called before the wallet prompt,
 * so a payload that differs from the accepted quote is never signed.
 *
 * On Confidential Intents the intent's shape is not pinned down yet: the
 * signer, the deadline and the receiver of every transfer are checked, and
 * intents that change account control are refused.
 */
export const assertSwapTransferIntent = (
  prepared: PreparedIntent,
  expected: SwapTransferExpectation,
) => {
  let parsed: IntentMessage;

  try {
    parsed = JSON.parse(
      prepared.standard === 'nep413'
        ? prepared.payload.message
        : prepared.payload,
    ) as IntentMessage;
  } catch {
    throw mismatch('it is not JSON');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw mismatch('it is not an intent message');
  }

  if (parsed.signer_id !== expected.signerId) {
    throw mismatch(`it is signed by ${String(parsed.signer_id)}`);
  }

  const deadline =
    typeof parsed.deadline === 'string' ? Date.parse(parsed.deadline) : NaN;

  if (
    Number.isNaN(deadline) ||
    deadline > (expected.now ?? Date.now()) + MAX_DEADLINE_MS
  ) {
    throw mismatch('its deadline is missing or too far ahead');
  }

  const intents = Array.isArray(parsed.intents)
    ? (parsed.intents as IntentEntry[])
    : [];

  if (
    intents.some(
      (entry) =>
        typeof entry?.intent === 'string' &&
        ACCOUNT_CONTROL_INTENTS.includes(entry.intent),
    )
  ) {
    throw mismatch('it changes who controls the account');
  }

  const transfers = intents.filter((entry) => entry?.intent === 'transfer');

  if (
    transfers.some((entry) => entry.receiver_id !== expected.depositAddress)
  ) {
    throw mismatch('a transfer does not go to the deposit address');
  }

  if (expected.isConfidential) {
    return;
  }

  const verifyingContract =
    prepared.standard === 'nep413'
      ? prepared.payload.recipient
      : parsed.verifying_contract;

  if (
    verifyingContract !== INTENTS_CONTRACT ||
    (parsed.verifying_contract !== undefined &&
      parsed.verifying_contract !== INTENTS_CONTRACT)
  ) {
    throw mismatch(`it is for ${String(verifyingContract)}`);
  }

  if (intents.length !== 1 || transfers.length !== 1) {
    throw mismatch('it must be exactly one transfer');
  }

  const tokens = transfers[0]?.tokens;

  if (
    !tokens ||
    typeof tokens !== 'object' ||
    Object.keys(tokens).length !== 1 ||
    String((tokens as Record<string, unknown>)[expected.tokenId]) !==
      expected.amount
  ) {
    throw mismatch(
      `the transfer must move exactly ${expected.amount} of ${expected.tokenId}`,
    );
  }
};
