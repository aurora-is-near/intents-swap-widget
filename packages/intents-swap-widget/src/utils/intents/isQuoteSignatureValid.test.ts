/**
 * @jest-environment node
 */
import { base58 } from '@scure/base';
import { KeyPair } from 'near-api-js';
import {
  quoteHash,
  QuoteRequest,
  type QuoteResponse,
} from '@defuse-protocol/one-click-sdk-typescript';

import { isQuoteSignatureValid } from './isQuoteSignatureValid';

const keyPair = KeyPair.fromRandom('ed25519');
const publicKey = keyPair.getPublicKey().toString();

const sign = (response: QuoteResponse): QuoteResponse => ({
  ...response,
  signature: `ed25519:${base58.encode(
    keyPair.sign(new TextEncoder().encode(quoteHash(response))).signature,
  )}`,
});

const quoteRequest = {
  dry: false,
  swapType: QuoteRequest.swapType.EXACT_INPUT,
  slippageTolerance: 100,
  originAsset: 'nep141:wrap.near',
  depositType: QuoteRequest.depositType.ORIGIN_CHAIN,
  destinationAsset: 'nep141:usdt.tether-token.near',
  amount: '1000000000000000000000000',
  refundTo: 'alice.near',
  refundType: QuoteRequest.refundType.ORIGIN_CHAIN,
  recipient: 'alice.near',
  recipientType: QuoteRequest.recipientType.DESTINATION_CHAIN,
  deadline: '2026-11-23T12:00:00.000Z',
  appFees: [{ recipient: 'fees.near', fee: 10 }],
} satisfies QuoteRequest;

const signedResponse = sign({
  correlationId: 'test-correlation-id',
  timestamp: '2026-11-23T11:00:00.000Z',
  signature: '',
  quoteRequest,
  quote: {
    amountIn: '1000000000000000000000000',
    amountInFormatted: '1',
    amountInUsd: '3.00',
    minAmountIn: '1000000000000000000000000',
    amountOut: '3000000',
    amountOutFormatted: '3',
    amountOutUsd: '3.00',
    minAmountOut: '2970000',
    depositAddress: 'deposit.near',
    deadline: '2026-11-23T12:00:00.000Z',
    timeWhenInactive: '2026-11-23T12:00:00.000Z',
    timeEstimate: 30,
  },
});

// A real quote signed by 1Click. The quotes above are signed over the SDK's own
// hash, so they can't tell when that hash differs from what 1Click signs.
const auroraQuoteRequest = {
  dry: false,
  swapType: QuoteRequest.swapType.EXACT_INPUT,
  depositType: QuoteRequest.depositType.ORIGIN_CHAIN,
  depositMode: QuoteRequest.depositMode.SIMPLE,
  quoteWaitingTimeMs: 0,
  amount: '3088500',
  originAsset:
    'nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near',
  destinationAsset:
    'nep141:aaaaaa20d9e0e2461697782ef11675f668207961.factory.bridge.near',
  slippageTolerance: 100,
  refundTo: '0x195954FBa43C1A4266F5A66B4Fe468f459Fd0611',
  refundType: QuoteRequest.refundType.ORIGIN_CHAIN,
  recipient: 'aurora',
  recipientType: QuoteRequest.recipientType.DESTINATION_CHAIN,
  virtualChainRecipient: '0x195954FBa43C1A4266F5A66B4Fe468f459Fd0611',
  deadline: '2026-12-21T15:24:58.901Z',
} satisfies QuoteRequest;

const auroraResponse: QuoteResponse = {
  correlationId: '84072819-337f-4e02-ba4f-eb41f18f36a6',
  timestamp: '2026-12-21T14:24:59.515Z',
  signature:
    'ed25519:2f6nmhMQQZNDUDFGMe3f2i5Y4KtSdD1gm4rMVB8YVkFQorC1DDyv8ZoHBZuHq5ek35oggzywKrfD56ouQ8KCNbkF',
  quoteRequest: {
    ...auroraQuoteRequest,
    referral: 'aurora-widget-widget-studio-user',
  },
  quote: {
    timeEstimate: 27,
    deadline: '2026-12-24T15:24:58.901Z',
    timeWhenInactive: '2026-12-24T15:24:58.901Z',
    depositAddress: '0x30d328C6964Bc7F4b5838f03c558cc0ac48056f1',
    amountIn: '3088500',
    amountInFormatted: '3.0885',
    amountInUsd: '3.087539476500',
    minAmountIn: '3088500',
    amountOut: '117723305528173753192',
    amountOutFormatted: '117.723305528173753192',
    amountOutUsd: '3.072401689327',
    minAmountOut: '116546072472892015660',
    refundFee: '5300',
    withdrawFee: '0',
  },
};

describe('isQuoteSignatureValid', () => {
  it('accepts a real 1Click quote to Aurora', () => {
    expect(isQuoteSignatureValid(auroraQuoteRequest, auroraResponse)).toBe(
      true,
    );
  });

  it('rejects a real Aurora quote whose virtual chain recipient was changed', () => {
    const virtualChainRecipient = '0x0000000000000000000000000000000000000001';

    // Changed on both sides, so only the signature can catch it.
    expect(
      isQuoteSignatureValid(
        { ...auroraQuoteRequest, virtualChainRecipient },
        {
          ...auroraResponse,
          quoteRequest: {
            ...auroraResponse.quoteRequest,
            virtualChainRecipient,
          },
        },
      ),
    ).toBe(false);
  });

  it('accepts a quote signed by the 1Click key', () => {
    expect(isQuoteSignatureValid(quoteRequest, signedResponse, publicKey)).toBe(
      true,
    );
  });

  it('rejects a quote whose deposit address was changed', () => {
    const tampered = {
      ...signedResponse,
      quote: { ...signedResponse.quote, depositAddress: 'attacker.near' },
    };

    expect(isQuoteSignatureValid(quoteRequest, tampered, publicKey)).toBe(
      false,
    );
  });

  it('rejects a quote with its signature removed', () => {
    expect(
      isQuoteSignatureValid(
        quoteRequest,
        { ...signedResponse, signature: '' },
        publicKey,
      ),
    ).toBe(false);
  });

  it('ignores fields 1Click does not sign, such as app fees', () => {
    const withOtherFees = {
      ...signedResponse,
      quoteRequest: { ...quoteRequest, appFees: [] },
    };

    expect(isQuoteSignatureValid(quoteRequest, withOtherFees, publicKey)).toBe(
      true,
    );
  });

  it.each([
    ['recipient', { recipient: 'bob.near' }],
    ['amount', { amount: '1' }],
    ['destination asset', { destinationAsset: 'nep141:wrap.near' }],
    ['deadline', { deadline: '2026-11-23T13:00:00.000Z' }],
  ])('rejects a genuine quote signed for another %s', (_, requestOverrides) => {
    expect(
      isQuoteSignatureValid(
        { ...quoteRequest, ...requestOverrides },
        signedResponse,
        publicKey,
      ),
    ).toBe(false);
  });

  it('accepts the same deadline written another way', () => {
    expect(
      isQuoteSignatureValid(
        { ...quoteRequest, deadline: '2026-11-23T12:00:00Z' },
        signedResponse,
        publicKey,
      ),
    ).toBe(true);
  });

  it('accepts optional fields 1Click echoes back as null', () => {
    const withNulls = sign({
      ...signedResponse,
      quoteRequest: {
        ...quoteRequest,
        customRecipientMsg: null as unknown as undefined,
      },
    });

    expect(isQuoteSignatureValid(quoteRequest, withNulls, publicKey)).toBe(
      true,
    );
  });

  it('rejects a quote signed by another key', () => {
    expect(isQuoteSignatureValid(quoteRequest, signedResponse)).toBe(false);
  });

  it.each([
    ['origin', { ...quoteRequest, originAsset: 'aurora:btc' }],
    ['destination', { ...quoteRequest, destinationAsset: 'AURORA:XMR' }],
  ])('skips a two-leg quote by its %s asset', (_, request) => {
    expect(
      isQuoteSignatureValid(
        request,
        { ...signedResponse, signature: '' },
        publicKey,
      ),
    ).toBe(true);
  });
});
