import { describe, expect, it } from 'vitest';

import { formatAtomic } from '../loanFormat';

describe('formatAtomic', () => {
  it.each([
    [1_500_000n, 6, '1.5'],
    [2_000_000n, 6, '2'],
    [1n, 6, '0.000001'],
    [123_456_789_000n, 6, '123,457'],
    [1_234_500_000_000_000_000n, 18, '1.23'],
  ])('formats %s (%s decimals) as %s', (amount, decimals, text) => {
    expect(formatAtomic(amount, decimals)).toBe(text);
  });
});
