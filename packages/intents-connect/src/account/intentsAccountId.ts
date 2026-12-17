import { base58, hex } from '@scure/base';

import { decodeStellarAccount } from '@/account/stellar';
import { tonAddressKey } from '@/account/ton';
import { decodeTronAddress } from '@/account/tron';
import type { SigningStandard } from '@/types/signing';
import type { WalletConnector } from '@/types/wallet';

/** The wallet families an intents account can be derived for. */
export type IntentsAccountFamily =
  | 'evm'
  | 'sol'
  | 'near'
  | 'stellar'
  | 'tron'
  | 'ton';

const EVM_ADDRESS = /^0x[0-9a-f]{40}$/i;
// NEAR account ids: 2-64 chars of lowercase alphanumerics separated by single
// `-`, `_` or `.` — implicit (64-hex) and EVM-style (0x…) ids included.
const NEAR_ACCOUNT_ID = /^(([a-z\d]+[-_])*[a-z\d]+\.)*([a-z\d]+[-_])*[a-z\d]+$/;

const decodeSolanaAddress = (address: string): Uint8Array | undefined => {
  try {
    const bytes = base58.decode(address);

    return bytes.length === 32 ? bytes : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The `intents.near` account id a wallet address signs for.
 *
 * - EVM and NEAR: the address, lower-cased.
 * - Solana: the hex of the 32-byte public key the base58 address encodes.
 * - Stellar: the hex of the 32-byte public key the `G…` StrKey encodes.
 * - TRON: `0x` and the hex of the 20 address bytes the `T…` address encodes,
 *   which is how the MPC path names it.
 * - TON: none from the address. It's the hex of the wallet's public key,
 *   which a TON address doesn't carry.
 *
 * Returns `undefined` for an address that does not fit its family, rather than
 * deriving an id nobody can sign for.
 */
export const getIntentsAccountId = ({
  family,
  address,
}: {
  family: IntentsAccountFamily;
  address: string | undefined;
}): string | undefined => {
  if (!address) {
    return undefined;
  }

  switch (family) {
    case 'evm':
      return EVM_ADDRESS.test(address) ? address.toLowerCase() : undefined;

    case 'near': {
      const accountId = address.toLowerCase();

      return accountId.length >= 2 &&
        accountId.length <= 64 &&
        NEAR_ACCOUNT_ID.test(accountId)
        ? accountId
        : undefined;
    }

    case 'sol': {
      const bytes = decodeSolanaAddress(address);

      return bytes ? hex.encode(bytes) : undefined;
    }

    case 'stellar': {
      const bytes = decodeStellarAccount(address);

      return bytes ? hex.encode(bytes) : undefined;
    }

    case 'tron': {
      const bytes = decodeTronAddress(address);

      return bytes ? `0x${hex.encode(bytes)}` : undefined;
    }

    default:
      return undefined;
  }
};

/**
 * Whether `address` is a wallet address of `family`, by the same rules
 * `getIntentsAccountId` reads it with:
 *
 * - EVM: `0x` and 40 hex digits, any case.
 * - NEAR: a 2–64 character account id, named or implicit (case-insensitive,
 *   as `getIntentsAccountId` lower-cases it).
 * - Solana: base58 of a 32-byte public key.
 * - Stellar: a `G…` account StrKey with a valid checksum.
 * - TRON: by form alone — base58 decoding to 25 bytes with the mainnet `0x41`
 *   prefix (a `T…` address). The base58check checksum is not verified, so a
 *   mistyped character in the checksum bytes can still pass.
 * - TON: by form alone — raw `<workchain>:<64 hex>`, or user-friendly
 *   (`EQ…`/`UQ…`) as 48 base64/base64url characters. Neither the CRC16 nor
 *   the flag byte is verified, so any 48 such characters pass.
 */
export const isWalletAddress = (
  family: IntentsAccountFamily,
  address: string,
): boolean => {
  switch (family) {
    case 'evm':
    case 'near':
    case 'sol':
    case 'stellar':
    case 'tron':
      return getIntentsAccountId({ family, address }) !== undefined;

    case 'ton':
      // A TON address carries no account id, so check its form alone.
      return tonAddressKey(address) !== undefined;

    default: {
      const unknownFamily: never = family;

      throw new Error(`Unknown account family: ${String(unknownFamily)}`);
    }
  }
};

const FAMILY_BY_STANDARD: Partial<
  Record<SigningStandard, IntentsAccountFamily>
> = {
  erc191: 'evm',
  raw_ed25519: 'sol',
  nep413: 'near',
  sep53: 'stellar',
  tip191: 'tron',
  ton_connect: 'ton',
};

/** The account family a signing standard proves ownership for. */
export const getFamilyForStandard = (
  standard: SigningStandard,
): IntentsAccountFamily | undefined => FAMILY_BY_STANDARD[standard];

/**
 * The intents account id of a connected `WalletConnector`, or `undefined` while
 * it is disconnected or signs with a standard this package cannot derive an
 * account for.
 */
export const getWalletIntentsAccountId = (
  wallet:
    | Pick<WalletConnector, 'signingStandard' | 'getAddress'>
    | null
    | undefined,
): string | undefined => {
  if (!wallet) {
    return undefined;
  }

  const family = getFamilyForStandard(wallet.signingStandard);

  return family
    ? getIntentsAccountId({ family, address: wallet.getAddress() })
    : undefined;
};
