import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SwapModePanel } from '../SwapModePanel';

const renderPanel = (quotes = {}) =>
  render(
    <SwapModePanel
      isQuoting={false}
      mode="confidential"
      onModeChange={vi.fn()}
      quotes={quotes}
    />,
  );

describe('SwapModePanel', () => {
  it('shows both quotes, the confidential one with no eye to hide it', () => {
    renderPanel({ confidential: '≈ 1.367729 USDC', public: '≈ 1.37186 USDC' });

    expect(screen.getByText('≈ 1.367729 USDC')).toBeInTheDocument();
    expect(screen.getByText('≈ 1.37186 USDC')).toBeInTheDocument();
    expect(screen.queryByText('Hidden')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /confidential quote/ }),
    ).not.toBeInTheDocument();
  });

  it('shows a dash before any quote', () => {
    renderPanel();

    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('picks a mode from the card', async () => {
    const user = userEvent.setup();
    const onModeChange = vi.fn();

    render(
      <SwapModePanel
        isQuoting={false}
        mode="public"
        onModeChange={onModeChange}
        quotes={{ confidential: '≈ 1 USDC' }}
      />,
    );

    await user.click(screen.getByRole('button', { name: /^Confidential/ }));

    expect(onModeChange).toHaveBeenCalledWith('confidential');
  });
});
