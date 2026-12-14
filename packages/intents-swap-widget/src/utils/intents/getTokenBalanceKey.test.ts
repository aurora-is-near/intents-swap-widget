import { getTokenBalanceKey } from './getTokenBalanceKey';

describe('getTokenBalanceKey', () => {
  const assetId = 'nep141:wrap.near';

  it('keys wallet, intents and confidential balances apart', () => {
    expect(
      getTokenBalanceKey({ assetId, blockchain: 'near', isIntent: false }),
    ).toBe('nep141:wrap.near-near');
    expect(
      getTokenBalanceKey({ assetId, blockchain: 'near', isIntent: true }),
    ).toBe('intent-nep141:wrap.near');
    expect(
      getTokenBalanceKey({
        assetId,
        blockchain: 'near',
        isIntent: true,
        isConfidential: true,
      }),
    ).toBe('confidential-nep141:wrap.near');
  });
});
