import { describe, expect, it } from 'vitest';

import type { FundingAsset } from '@/domains/wallet/types';

import { payableTokens } from '../PayWithPicker';

const token = (
  assetId: string,
  overrides: Partial<FundingAsset> = {},
): FundingAsset => ({
  assetId,
  symbol: assetId,
  chain: 'base',
  decimals: 18,
  amount: 1n,
  ...overrides,
});

const ETH = token('eth');
const USDC = token('usdc');
const WETH = token('weth');

describe('payableTokens', () => {
  it('lists the token the operation needs first, then the wallet’s order', () => {
    expect(payableTokens([ETH, USDC, WETH], 'weth')).toEqual([WETH, ETH, USDC]);
    expect(payableTokens([ETH, USDC], 'weth')).toEqual([ETH, USDC]);
  });

  it('leaves out what can’t pay, the needed token included', () => {
    expect(
      payableTokens(
        [ETH, token('weth', { unavailableReason: 'x' }), USDC],
        'weth',
      ),
    ).toEqual([ETH, USDC]);
  });
});
