import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StepCard } from '../StepCard';

describe('StepCard', () => {
  it('names its region by the heading, with the number hidden', () => {
    render(
      <StepCard
        aside={<span>Available 2 WETH</span>}
        description="What you put up as collateral."
        step={1}
        title="Select your collateral"
        titleId="step-1">
        <button type="button">Pick</button>
      </StepCard>,
    );

    const region = screen.getByRole('region', {
      name: 'Select your collateral',
    });

    expect(within(region).getByRole('heading', { level: 2 })).toHaveAttribute(
      'id',
      'step-1',
    );
    expect(region).toHaveTextContent('What you put up as collateral.');
    expect(region).toHaveTextContent('Available 2 WETH');
    expect(within(region).getByText('1')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(within(region).getByRole('button', { name: 'Pick' })).toBeVisible();
  });
});
