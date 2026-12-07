import type { Chains, EvmChains } from '@/types/chain';
import type { Token } from '@/types/token';
import { DRY_QUOTE_ZERO_ADDRESSES } from '../constants/chains';
import { isEvmChain } from './evm/isEvmChain';

/**
 * A placeholder address on `tokenBlockchain` for a dry quote's recipient or
 * refund. EVM chains, and any chain with no placeholder of its own (such as
 * Hypercore, which takes EVM addresses), get the EVM one.
 */
export function getDryQuoteAddress(
  tokenBlockchain: Chains | EvmChains,
  isIntent?: boolean,
): string {
  if (isIntent) {
    return DRY_QUOTE_ZERO_ADDRESSES.near;
  }

  if (isEvmChain(tokenBlockchain)) {
    return DRY_QUOTE_ZERO_ADDRESSES.evm;
  }

  return tokenBlockchain in DRY_QUOTE_ZERO_ADDRESSES
    ? DRY_QUOTE_ZERO_ADDRESSES[
        tokenBlockchain as keyof typeof DRY_QUOTE_ZERO_ADDRESSES
      ]
    : DRY_QUOTE_ZERO_ADDRESSES.evm;
}

/**
 * A placeholder for a dry quote's intents account on `tokenBlockchain`: an
 * address an intents account derives from (`getIntentsAccountId`), which
 * only EVM, NEAR, Solana and Stellar addresses do. Other chains get the EVM
 * one, as all chains did before they had placeholders of their own.
 */
export function getDryQuoteIntentsAddress(
  tokenBlockchain: Chains | EvmChains,
): string {
  switch (tokenBlockchain) {
    case 'near':
    case 'sol':
    case 'stellar':
      return DRY_QUOTE_ZERO_ADDRESSES[tokenBlockchain];
    default:
      return DRY_QUOTE_ZERO_ADDRESSES.evm;
  }
}

/**
 * A dry quote's recipient for `targetToken`: its chain's placeholder, or an
 * intents placeholder for an intents balance, which is credited to the
 * intents account the address derives.
 */
export function getDryQuoteRecipientAddress(
  targetToken: Pick<Token, 'blockchain' | 'isIntent'>,
): string {
  return targetToken.isIntent
    ? getDryQuoteIntentsAddress(targetToken.blockchain)
    : getDryQuoteAddress(targetToken.blockchain);
}

/**
 * A dry quote's refund address for `sourceToken`. An intents balance
 * refunds to a NEAR account; a refund to an intents account (`toIntents`,
 * refund type INTENTS) needs an address an intents account derives from,
 * as 1Click rejects a Tron or Bitcoin address there ("refundTo is not
 * valid"); any other refund goes to the source chain's placeholder.
 */
export function getDryQuoteRefundAddress(
  sourceToken: Pick<Token, 'blockchain' | 'isIntent'>,
  toIntents: boolean,
): string {
  if (sourceToken.isIntent) {
    return DRY_QUOTE_ZERO_ADDRESSES.near;
  }

  return toIntents
    ? getDryQuoteIntentsAddress(sourceToken.blockchain)
    : getDryQuoteAddress(sourceToken.blockchain);
}
