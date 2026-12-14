import type { Token } from '@/types/token';
import { createFilterBySelectedChain } from './filterBySelectedChain';

const token = (overrides: Partial<Token>): Token => ({
  assetId: 'nep141:eth.omft.near',
  symbol: 'ETH',
  blockchain: 'eth',
  decimals: 18,
  price: 1,
  icon: '',
  isIntent: false,
  chainName: 'Ethereum',
  name: 'Ether',
  ...overrides,
});

const eth = token({});
const usdcOnEth = token({ assetId: 'nep141:usdc-eth', symbol: 'USDC' });
const sol = token({ assetId: 'nep141:sol.omft.near', blockchain: 'sol' });

const filter = (selectedChain: 'all' | 'eth' = 'all') =>
  createFilterBySelectedChain({
    search: '',
    selectedChain,
    chainsFilter: { intents: 'none', external: 'with-balance' },
    supportedChains: ['eth'],
    intentBalances: {},
    walletBalances: {
      'nep141:eth.omft.near-eth': '1000',
      'nep141:usdc-eth-eth': '0',
      'nep141:sol.omft.near-sol': '5',
    },
    uniqueIntentTokenIds: [],
  });

describe('createFilterBySelectedChain: external with-balance', () => {
  it('keeps wallet tokens with a balance', () => {
    expect(filter()(eth)).toBe(true);
    expect(filter('eth')(eth)).toBe(true);
  });

  it('drops wallet tokens without a balance', () => {
    expect(filter()(usdcOnEth)).toBe(false);
  });

  it("drops tokens on chains the wallet isn't on", () => {
    expect(filter()(sol)).toBe(false);
  });
});

describe('createFilterBySelectedChain: Confidential Intents', () => {
  const usdc = token({
    assetId: 'nep141:usdc.near',
    symbol: 'USDC',
    blockchain: 'near',
    isIntent: true,
  });

  const confidentialUsdc = { ...usdc, isConfidential: true };
  const confidentialEth = token({
    assetId: 'nep141:eth.omft.near',
    isIntent: true,
    isConfidential: true,
  });

  const confidentialFilter = (
    selectedChain: 'all' | 'intents' | 'confidential',
    intents: 'all' | 'with-balance' | 'none' = 'all',
  ) =>
    createFilterBySelectedChain({
      search: '',
      selectedChain,
      chainsFilter: { intents, external: 'all' },
      supportedChains: ['eth'],
      intentBalances: { 'intent-nep141:usdc.near': '7' },
      walletBalances: {
        'intent-nep141:usdc.near': '7',
        'confidential-nep141:eth.omft.near': '3',
      },
      uniqueIntentTokenIds: ['nep141:usdc.near'],
    });

  it('lists only confidential tokens under Confidential Intents', () => {
    expect(confidentialFilter('confidential')(confidentialUsdc)).toBe(true);
    expect(confidentialFilter('confidential')(usdc)).toBe(false);
    expect(confidentialFilter('confidential')(eth)).toBe(false);
  });

  it('never lists confidential tokens under another network', () => {
    expect(confidentialFilter('all')(confidentialUsdc)).toBe(false);
    expect(confidentialFilter('intents')(confidentialUsdc)).toBe(false);
  });

  it('lists a held confidential token even when it is not the unique pick', () => {
    expect(confidentialFilter('confidential')(confidentialEth)).toBe(true);
  });

  it('keeps only held tokens with the with-balance filter', () => {
    expect(
      confidentialFilter('confidential', 'with-balance')(confidentialEth),
    ).toBe(true);
    expect(
      confidentialFilter('confidential', 'with-balance')(confidentialUsdc),
    ).toBe(false);
  });

  it('lists nothing when intents balances are off', () => {
    expect(confidentialFilter('confidential', 'none')(confidentialEth)).toBe(
      false,
    );
  });
});
