import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { LoanCta } from '../LoanCta';

describe('LoanCta', () => {
  it('names the selected market while connecting', () => {
    render(
      <LoanCta
        marketName="Morpho"
        state={{ kind: 'connect' }}
        onBorrow={vi.fn()}
        onConnect={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('button', {
        name: 'Connect wallet to borrow on Morpho',
      }),
    ).toBeEnabled();
  });

  it('names no market before any loads', () => {
    render(
      <LoanCta
        state={{ kind: 'connect' }}
        onBorrow={vi.fn()}
        onConnect={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Connect wallet to borrow' }),
    ).toBeEnabled();
  });
});
