import { CHAINS, DRY_QUOTE_ZERO_ADDRESSES } from '@/constants/chains';
import { getIntentsAccountTypeFromAddress } from './chains/getIntentsAccountTypeFromAddress';
import { isValidChainAddress } from './checkers/isValidChainAddress';
import {
  getDryQuoteAddress,
  getDryQuoteIntentsAddress,
  getDryQuoteRecipientAddress,
  getDryQuoteRefundAddress,
} from './getDryQuoteAddress';
import { getIntentsAccountId } from './intents/getIntentsAccountId';

describe('getDryQuoteAddress', () => {
  // 1Click rejects a recipient in another chain's format, which left a
  // non-EVM destination such as Tron with no quote before a wallet connects.
  it.each(CHAINS)('gives a valid address on chain %s', (chain) => {
    expect(isValidChainAddress(chain, getDryQuoteAddress(chain))).toBe(true);
  });

  it('gives the EVM placeholder on EVM chains', () => {
    expect(getDryQuoteAddress('eth')).toBe(DRY_QUOTE_ZERO_ADDRESSES.evm);
    expect(getDryQuoteAddress('base')).toBe(DRY_QUOTE_ZERO_ADDRESSES.evm);
  });

  it('gives a NEAR account for an intents balance on any chain', () => {
    expect(getDryQuoteAddress('tron', true)).toBe(
      DRY_QUOTE_ZERO_ADDRESSES.near,
    );
    expect(getDryQuoteAddress('eth', true)).toBe(DRY_QUOTE_ZERO_ADDRESSES.near);
  });

  it('gives each chain its own format', () => {
    expect(getDryQuoteAddress('tron')).toBe(DRY_QUOTE_ZERO_ADDRESSES.tron);
    expect(getDryQuoteAddress('btc')).toBe(DRY_QUOTE_ZERO_ADDRESSES.btc);
    expect(getDryQuoteAddress('sol')).toBe(DRY_QUOTE_ZERO_ADDRESSES.sol);
  });
});

describe('getDryQuoteIntentsAddress', () => {
  // Without one, a dry quote to Bitcoin threw "No corresponding intents
  // account" before asking 1Click.
  it.each(CHAINS)('derives an intents account on chain %s', (chain) => {
    const address = getDryQuoteIntentsAddress(chain);

    expect(
      getIntentsAccountId({
        addressType: getIntentsAccountTypeFromAddress(address),
        walletAddress: address,
      }),
    ).toBeTruthy();
  });

  it('keeps the chains that derive one on their own placeholder', () => {
    expect(getDryQuoteIntentsAddress('sol')).toBe(DRY_QUOTE_ZERO_ADDRESSES.sol);
    expect(getDryQuoteIntentsAddress('near')).toBe(
      DRY_QUOTE_ZERO_ADDRESSES.near,
    );
    expect(getDryQuoteIntentsAddress('stellar')).toBe(
      DRY_QUOTE_ZERO_ADDRESSES.stellar,
    );
  });

  it('gives the others the EVM placeholder', () => {
    expect(getDryQuoteIntentsAddress('btc')).toBe(DRY_QUOTE_ZERO_ADDRESSES.evm);
    expect(getDryQuoteIntentsAddress('tron')).toBe(
      DRY_QUOTE_ZERO_ADDRESSES.evm,
    );
  });
});

describe('getDryQuoteRecipientAddress', () => {
  it('sends to the target chain in its own format', () => {
    expect(
      getDryQuoteRecipientAddress({ blockchain: 'tron', isIntent: false }),
    ).toBe(DRY_QUOTE_ZERO_ADDRESSES.tron);
  });

  it('credits an intents balance to an intents placeholder', () => {
    expect(
      getDryQuoteRecipientAddress({ blockchain: 'tron', isIntent: true }),
    ).toBe(DRY_QUOTE_ZERO_ADDRESSES.evm);
    expect(
      getDryQuoteRecipientAddress({ blockchain: 'sol', isIntent: true }),
    ).toBe(DRY_QUOTE_ZERO_ADDRESSES.sol);
  });
});

describe('getDryQuoteRefundAddress', () => {
  // 1Click answered "refundTo is not valid" to a Tron address refunded to
  // an intents account.
  it('refunds to an intents account with an intents placeholder', () => {
    expect(
      getDryQuoteRefundAddress({ blockchain: 'tron', isIntent: false }, true),
    ).toBe(DRY_QUOTE_ZERO_ADDRESSES.evm);
    expect(
      getDryQuoteRefundAddress({ blockchain: 'btc', isIntent: false }, true),
    ).toBe(DRY_QUOTE_ZERO_ADDRESSES.evm);
  });

  it('refunds to the origin chain with its own placeholder', () => {
    expect(
      getDryQuoteRefundAddress({ blockchain: 'tron', isIntent: false }, false),
    ).toBe(DRY_QUOTE_ZERO_ADDRESSES.tron);
  });

  it('refunds an intents balance to a NEAR account', () => {
    expect(
      getDryQuoteRefundAddress({ blockchain: 'tron', isIntent: true }, true),
    ).toBe(DRY_QUOTE_ZERO_ADDRESSES.near);
  });
});
