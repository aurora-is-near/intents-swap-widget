import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ManagePanel } from '../ManagePanel';

const requests = { repay: 0, add: 0 };

describe('ManagePanel', () => {
  it('marks Add collateral "Soon" without its panel', () => {
    render(<ManagePanel repay={<p>Repay content</p>} requests={requests} />);

    expect(
      screen.getByRole('tab', { name: /Add collateral/ }),
    ).toHaveTextContent('Soon');
    expect(screen.getByRole('tab', { name: /Add collateral/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByText('Repay content')).toBeVisible();
  });

  it('shows the Add collateral tab once given', async () => {
    render(
      <ManagePanel
        addCollateral={<p>Add content</p>}
        repay={<p>Repay content</p>}
        requests={requests}
      />,
    );

    const tab = screen.getByRole('tab', { name: 'Add collateral' });

    expect(tab).not.toHaveTextContent('Soon');

    await userEvent.click(tab);

    expect(screen.getByText('Add content')).toBeVisible();
  });

  it('opens Add collateral when the banner asks', () => {
    const { rerender } = render(
      <ManagePanel
        addCollateral={<p>Add content</p>}
        repay={<p>Repay content</p>}
        requests={requests}
      />,
    );

    rerender(
      <ManagePanel
        addCollateral={<p>Add content</p>}
        repay={<p>Repay content</p>}
        requests={{ repay: 0, add: 1 }}
      />,
    );

    expect(screen.getByRole('tab', { name: 'Add collateral' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('falls back to Repay when the Add collateral panel goes away', async () => {
    const { rerender } = render(
      <ManagePanel
        addCollateral={<p>Add content</p>}
        repay={<p>Repay content</p>}
        requests={requests}
      />,
    );

    await userEvent.click(screen.getByRole('tab', { name: 'Add collateral' }));

    rerender(<ManagePanel repay={<p>Repay content</p>} requests={requests} />);

    expect(screen.getByText('Repay content')).toBeVisible();
  });

  it('ignores requests made before it was shown', () => {
    render(
      <ManagePanel
        addCollateral={<p>Add content</p>}
        repay={<p>Repay content</p>}
        requests={{ repay: 1, add: 1 }}
      />,
    );

    expect(screen.getByRole('tab', { name: 'Repay' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});
