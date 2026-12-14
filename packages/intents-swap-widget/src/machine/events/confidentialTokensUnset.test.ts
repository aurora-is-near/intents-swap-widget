import type { Context } from '@/machine/context';
import type { Token } from '@/types/token';

import { confidentialTokensUnset } from './confidentialTokensUnset';

const token = (overrides: Partial<Token>): Token => ({
  assetId: 'nep141:usdc.near',
  symbol: 'USDC',
  blockchain: 'near',
  decimals: 6,
  price: 1,
  icon: '',
  isIntent: true,
  chainName: 'Near',
  name: 'USDC',
  ...overrides,
});

describe('confidentialTokensUnset', () => {
  it('clears selected confidential tokens', () => {
    const ctx = {
      sourceToken: token({ isConfidential: true }),
      targetToken: token({ assetId: 'nep141:wrap.near', isConfidential: true }),
      sourceTokenAmount: '10',
      targetTokenAmount: '3',
    } as Context;

    confidentialTokensUnset(ctx);

    expect(ctx.sourceToken).toBeUndefined();
    expect(ctx.targetToken).toBeUndefined();
    expect(ctx.targetTokenAmount).toBe('');
  });

  it('keeps public tokens', () => {
    const source = token({});
    const target = token({ assetId: 'nep141:wrap.near', isIntent: false });
    const ctx = {
      sourceToken: source,
      targetToken: target,
      sourceTokenAmount: '10',
      targetTokenAmount: '3',
    } as Context;

    confidentialTokensUnset(ctx);

    expect(ctx.sourceToken).toBe(source);
    expect(ctx.targetToken).toBe(target);
    expect(ctx.targetTokenAmount).toBe('3');
  });
});
