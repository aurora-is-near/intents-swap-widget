import type { Context } from '@/machine/context';
import type { Token } from '@/types/token';
import { NATIVE_NEAR_DUMB_ASSET_ID, WNEAR_ASSET_ID } from '@/constants/tokens';

import { getIsNativeNearDeposit } from './getIsNativeNearDeposit';
import { getIsDirectTokenOnNearDeposit } from './getIsDirectTokenOnNearDeposit';

const token = (overrides: Partial<Token>): Token => ({
  assetId: 'nep141:usdc.near',
  symbol: 'USDC',
  blockchain: 'near',
  decimals: 6,
  price: 1,
  icon: '',
  isIntent: false,
  chainName: 'Near',
  name: 'USDC',
  ...overrides,
});

const ctxWith = (sourceToken: Token, targetToken: Token) =>
  ({ sourceToken, targetToken }) as Context;

describe('getIsDirectTokenOnNearDeposit', () => {
  it('is a direct deposit from the NEAR wallet to NEAR Intents', () => {
    expect(
      getIsDirectTokenOnNearDeposit(
        ctxWith(token({}), token({ isIntent: true })),
      ),
    ).toBe(true);
  });

  it('is not a direct deposit to Confidential Intents', () => {
    expect(
      getIsDirectTokenOnNearDeposit(
        ctxWith(token({}), token({ isIntent: true, isConfidential: true })),
      ),
    ).toBe(false);
  });
});

describe('getIsNativeNearDeposit', () => {
  const near = token({ assetId: NATIVE_NEAR_DUMB_ASSET_ID, symbol: 'NEAR' });

  it('is a native deposit from NEAR to wNEAR on NEAR Intents', () => {
    expect(
      getIsNativeNearDeposit(
        ctxWith(near, token({ assetId: WNEAR_ASSET_ID, isIntent: true })),
      ),
    ).toBe(true);
  });

  it('is not a native deposit to wNEAR on Confidential Intents', () => {
    expect(
      getIsNativeNearDeposit(
        ctxWith(
          near,
          token({
            assetId: WNEAR_ASSET_ID,
            isIntent: true,
            isConfidential: true,
          }),
        ),
      ),
    ).toBe(false);
  });
});
