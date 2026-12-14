/* eslint-disable import/order */

// Mock the network boundary first: it breaks the config ↔ network import cycle.
import '../../tests/mock-axios-requests';

import { configStore } from '@/config';
import type { Context } from '@/machine/context';
import type { Token } from '@/types/token';

import { tokenSelect } from './tokenSelect';

const usdc: Token = {
  assetId: 'nep141:usdc.near',
  symbol: 'USDC',
  blockchain: 'near',
  decimals: 6,
  price: 1,
  icon: '',
  isIntent: true,
  chainName: 'Near',
  name: 'USDC',
};

const confidentialUsdc: Token = { ...usdc, isConfidential: true };
const eth: Token = { ...usdc, assetId: 'nep141:eth.omft.near', symbol: 'ETH' };

describe('tokenSelect', () => {
  beforeEach(() => {
    configStore.config = {
      ...configStore.config,
      enableAutoTokensSwitching: true,
    };
  });

  it('treats a confidential token as distinct from its public counterpart', () => {
    const ctx = { sourceToken: eth, targetToken: usdc } as Context;

    tokenSelect(ctx, { variant: 'source', token: confidentialUsdc });

    // Swapping public USDC for confidential USDC is a real swap, not a
    // reselection of the target that would rotate the pair.
    expect(ctx.sourceToken).toBe(confidentialUsdc);
    expect(ctx.targetToken).toBe(usdc);
  });

  it('still rotates when the same token is picked on the other side', () => {
    const ctx = {
      sourceToken: eth,
      targetToken: confidentialUsdc,
    } as Context;

    tokenSelect(ctx, { variant: 'source', token: { ...confidentialUsdc } });

    expect(ctx.sourceToken).toBe(confidentialUsdc);
    expect(ctx.targetToken).toBe(eth);
  });
});
