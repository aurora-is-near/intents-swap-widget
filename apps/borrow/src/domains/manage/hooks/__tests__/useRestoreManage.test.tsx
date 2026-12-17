import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { REPAY_INTENTS } from '@/domains/markets/config/intents';
import { dryExecution } from '@/tests/executionFixtures';

import { useRestoreManage } from '../useRestoreManage';

const refresh = vi.hoisted(() => vi.fn<() => Promise<unknown>>());

vi.mock('@aurora-is-near/intents-connect/react', () => ({
  useWalletExecutions: () => ({ status: 'ready', refresh }),
}));

const REPAY = {
  ...dryExecution(),
  id: 'exec-1',
  status: 'OPERATION_PENDING' as const,
  metadata: { intent: 'aave_repay' },
};

const restoring = (idle = true) => {
  const onRestore = vi.fn();
  const hook = renderHook(
    (props: { idle: boolean; address: string }) =>
      useRestoreManage({ ...props, intents: REPAY_INTENTS, onRestore }),
    { initialProps: { idle, address: '0xa' } },
  );

  return { ...hook, onRestore };
};

const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

describe('useRestoreManage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockReset().mockResolvedValue([REPAY]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('hands over a request on its way, once per wallet', async () => {
    const { onRestore, rerender } = restoring();

    await settle();

    expect(onRestore).toHaveBeenCalledWith(REPAY);

    rerender({ idle: false, address: '0xa' });
    rerender({ idle: true, address: '0xa' });
    await settle();

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('hands over a Morpho repay too', async () => {
    const morpho = { ...REPAY, metadata: { intent: 'morpho_repay' } };

    refresh.mockResolvedValue([morpho]);

    const { onRestore } = restoring();

    await settle();

    expect(onRestore).toHaveBeenCalledWith(morpho);
  });

  it('leaves a request of another kind alone', async () => {
    refresh.mockResolvedValue([
      { ...REPAY, metadata: { intent: 'morpho_withdraw' } },
    ]);

    const { onRestore } = restoring();

    await settle();

    expect(onRestore).not.toHaveBeenCalled();
  });

  it('looks again once idle when something was under way', async () => {
    const { onRestore, rerender } = restoring();

    // Started here before the list came back: it is dropped.
    rerender({ idle: false, address: '0xa' });
    await settle();

    expect(onRestore).not.toHaveBeenCalled();

    rerender({ idle: true, address: '0xa' });
    await settle();

    expect(refresh).toHaveBeenCalledTimes(2);
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it('asks again after a failed list', async () => {
    refresh
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined);

    const { onRestore } = restoring();

    await settle();
    await act(() => vi.advanceTimersByTimeAsync(15_000));

    expect(onRestore).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(15_000));

    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it('drops the list of a wallet that is no longer connected', async () => {
    refresh.mockResolvedValueOnce([REPAY]).mockResolvedValueOnce([]);

    const { onRestore, rerender } = restoring();

    rerender({ idle: true, address: '0xb' });
    await settle();

    expect(onRestore).not.toHaveBeenCalled();
  });
});
