import type { Token } from '@/types/token';

import { parse } from './parse';

// USDT0-style: one contract address, deployed on several chains.
const SHARED = '0x01bff41798a0bcf287b996046ca68b395dbc1071';

const token = (overrides: Partial<Token>): Token => ({
  assetId: 'nep141:token.omft.near',
  symbol: 'USDT0',
  name: 'USDT0',
  decimals: 6,
  price: 1,
  blockchain: 'eth',
  chainName: 'Ethereum',
  icon: '',
  isIntent: false,
  ...overrides,
});

const onArb = token({
  assetId: 'nep141:arb-usdt0.omft.near',
  blockchain: 'arb',
  contractAddress: SHARED,
});

const onOp = token({
  assetId: 'nep141:op-usdt0.omft.near',
  blockchain: 'op',
  contractAddress: SHARED,
});

const eth = token({
  assetId: 'nep141:eth.omft.near',
  symbol: 'ETH',
  blockchain: 'eth',
});

describe('parse', () => {
  it('credits a shared contract address to the token on the balance’s chain', () => {
    // Optimism listed first: matching on the address alone took it.
    const balances = parse(
      [onOp, onArb],
      [{ network: 'arb-mainnet', tokenAddress: SHARED, tokenBalance: '0x64' }],
    );

    expect(balances).toEqual({ 'nep141:arb-usdt0.omft.near-arb': '100' });
  });

  it('matches the contract address in any case', () => {
    expect(
      parse(
        [onArb],
        [
          {
            network: 'arb-mainnet',
            tokenAddress: SHARED.toUpperCase().replace('0X', '0x'),
            tokenBalance: '0x1',
          },
        ],
      ),
    ).toEqual({ 'nep141:arb-usdt0.omft.near-arb': '1' });
  });

  it('credits the native balance to the chain’s base token', () => {
    expect(
      parse(
        [eth, onArb],
        [{ network: 'eth-mainnet', tokenAddress: null, tokenBalance: '0xa' }],
      ),
    ).toEqual({ 'nep141:eth.omft.near-eth': '10' });
  });

  it('leaves out a token listed on no chain the balance is on', () => {
    expect(
      parse(
        [onOp],
        [
          {
            network: 'arb-mainnet',
            tokenAddress: SHARED,
            tokenBalance: '0x64',
          },
        ],
      ),
    ).toEqual({});
  });
});
