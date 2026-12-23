import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ApiKey } from '@/api/types';

import { ApiKeyCard } from './ApiKeyCard';

const deleteApiKey = vi.fn();

vi.mock('@/api/hooks', () => ({
  useDeleteApiKey: () => ({ mutate: deleteApiKey, status: 'idle' }),
}));

const apiKey: ApiKey = {
  isEnabled: true,
  apiKey: 'test-api-key-0000',
  createdAt: '2026-01-01T00:00:00.000Z',
  feeRules: {
    version: '1.0.0',
    default_fee: { type: 'bps', bps: 0, recipient: 'fees.near' },
    rules: [],
  } as unknown as ApiKey['feeRules'],
};

describe('ApiKeyCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('asks for confirmation before deleting a key', () => {
    render(<ApiKeyCard apiKey={apiKey} onClickFees={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /delete api key/i }));

    expect(deleteApiKey).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('deletes the key once confirmed', () => {
    render(<ApiKeyCard apiKey={apiKey} onClickFees={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /delete api key/i }));
    fireEvent.click(screen.getByRole('button', { name: /^delete key$/i }));

    expect(deleteApiKey).toHaveBeenCalledTimes(1);
  });

  it('keeps the key when cancelled', () => {
    render(<ApiKeyCard apiKey={apiKey} onClickFees={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /delete api key/i }));
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    expect(deleteApiKey).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
