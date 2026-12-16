import type { Token } from '@/types/token';
import { createFilterDeprecated } from './filterDeprecated';

const token = (overrides: Partial<Token>): Token => ({
  assetId: 'nep141:usdc.near',
  symbol: 'USDC',
  blockchain: 'bsc',
  decimals: 6,
  price: 1,
  icon: '',
  isIntent: true,
  chainName: 'Binance Smart Chain',
  name: 'USDC',
  ...overrides,
});

const deprecated = token({
  assetId: 'nep141:old-usdc.near',
  symbol: 'USDC(DEPRECATED)',
  name: 'USDC(DEPRECATED)',
});

describe('createFilterDeprecated', () => {
  it('keeps tokens that are not deprecated', () => {
    expect(createFilterDeprecated({})(token({}))).toBe(true);
  });

  it('hides deprecated tokens without a balance', () => {
    expect(createFilterDeprecated({})(deprecated)).toBe(false);
    expect(
      createFilterDeprecated({ 'intent-nep141:old-usdc.near': '0' })(
        deprecated,
      ),
    ).toBe(false);
  });

  it('keeps deprecated tokens the user holds', () => {
    expect(
      createFilterDeprecated({ 'intent-nep141:old-usdc.near': '1000' })(
        deprecated,
      ),
    ).toBe(true);
  });

  it('matches "deprecated" in the name or symbol, any case', () => {
    expect(
      createFilterDeprecated({})(token({ name: 'Old Token (deprecated)' })),
    ).toBe(false);
  });
});
