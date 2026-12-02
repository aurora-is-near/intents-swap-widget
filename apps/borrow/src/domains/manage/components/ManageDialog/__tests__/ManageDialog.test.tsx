import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ManageDialog } from '../ManageDialog';
import type { ManageDialogStep } from '../../../flow/view';
import type { ManageDialogContent } from '../ManageDialog';

const content: ManageDialogContent<'rejected' | 'delayed'> = {
  title: 'Confirm repayment',
  description: 'Your debt is reduced as soon as the transaction settles.',
  progressLabel: 'Repayment progress',
  rows: [['You pay', '600 USDC']],
  steps: [
    'Sign in your wallet',
    'Approve USDC',
    'Repay $600.00 USDC to Aave V3',
  ],
  workingNote: 'Repaying. Nothing to do but wait.',
  done: {
    title: 'Repayment sent',
    text: '$600.00 of debt repaid.',
    button: 'Done',
  },
  errorCopy: (kind) =>
    kind === 'rejected'
      ? {
          title: 'Signature rejected',
          text: 'Nothing was spent.',
          button: 'Try again',
          tone: 'error',
        }
      : {
          title: 'Taking longer',
          text: 'Still tracked.',
          button: 'Close',
          tone: 'warn',
        },
};

const dialog = (step: ManageDialogStep<'rejected' | 'delayed'> | undefined) => {
  const handlers = {
    onConfirm: vi.fn(),
    onClose: vi.fn(),
    onAction: vi.fn(),
  };

  render(<ManageDialog content={content} step={step} {...handlers} />);

  return handlers;
};

describe('ManageDialog', () => {
  it('confirms the rows and steps in the wallet', async () => {
    const { onConfirm } = dialog({ kind: 'confirm' });

    expect(
      screen.getByRole('dialog', { name: 'Confirm repayment' }),
    ).toBeVisible();
    expect(screen.getByText('600 USDC')).toBeVisible();

    await userEvent.click(
      screen.getByRole('button', { name: 'Confirm in wallet' }),
    );

    expect(onConfirm).toHaveBeenCalled();
  });

  it('notes what a pending step waits for', () => {
    dialog({
      kind: 'pending',
      active: 1,
      note: 'working',
      warning: false,
      closable: false,
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'Nothing to do but wait',
    );
    expect(
      screen.queryByRole('button', { name: 'Close' }),
    ).not.toBeInTheDocument();
  });

  it('names the error, and its button acts', async () => {
    const { onAction } = dialog({
      kind: 'error',
      error: 'rejected',
      cause: undefined,
      failedAt: 0,
      action: 'retry',
    });

    expect(screen.getByText('Signature rejected')).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(onAction).toHaveBeenCalledWith('retry');
  });

  it('says it is done', async () => {
    const { onClose } = dialog({ kind: 'done' });

    expect(
      screen.getByRole('heading', { name: 'Repayment sent' }),
    ).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(onClose).toHaveBeenCalled();
  });
});
