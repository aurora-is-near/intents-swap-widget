import type { Context } from '@/machine/context';
import type { Token } from '@/types/token';

import { confidentialModeSet } from './confidentialModeSet';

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

const ctxWith = (sourceToken?: Token, targetToken?: Token) =>
  ({
    confidentialMode: 'confidential',
    sourceToken,
    targetToken,
    sourceTokenAmount: '10',
    targetTokenAmount: '10',
  }) as Context;

describe('confidentialModeSet', () => {
  it('moves selected confidential tokens to NEAR Intents when going public', () => {
    const ctx = ctxWith(
      token({ isConfidential: true }),
      token({ assetId: 'nep141:wrap.near', isConfidential: true }),
    );

    confidentialModeSet(ctx, 'public');

    expect(ctx.confidentialMode).toBe('public');
    expect(ctx.sourceToken).toMatchObject({
      assetId: 'nep141:usdc.near',
      isIntent: true,
      isConfidential: false,
    });
    expect(ctx.targetToken).toMatchObject({
      assetId: 'nep141:wrap.near',
      isConfidential: false,
    });
  });

  it('keeps confidential tokens in confidential mode', () => {
    const source = token({ isConfidential: true });
    const ctx = ctxWith(source, undefined);

    confidentialModeSet(ctx, 'confidential');

    expect(ctx.sourceToken).toBe(source);
    expect(ctx.targetToken).toBeUndefined();
  });

  it('leaves public tokens untouched', () => {
    const source = token({});
    const ctx = ctxWith(source, undefined);

    confidentialModeSet(ctx, 'public');

    expect(ctx.sourceToken).toBe(source);
  });

  it('clears the target when going public would leave the same token on both sides', () => {
    const ctx = ctxWith(token({ isConfidential: true }), token({}));

    confidentialModeSet(ctx, 'public');

    expect(ctx.sourceToken).toMatchObject({
      assetId: 'nep141:usdc.near',
      isConfidential: false,
    });
    expect(ctx.sourceTokenAmount).toBe('10');
    expect(ctx.targetToken).toBeUndefined();
    expect(ctx.targetTokenAmount).toBe('');
  });
});
