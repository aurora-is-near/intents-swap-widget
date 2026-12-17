import { IN_FLIGHT_STATUSES } from '@aurora-is-near/intents-connect';
import { useWalletExecutions } from '@aurora-is-near/intents-connect/react';
import { useEffect, useRef } from 'react';
import type { Execution } from '@aurora-is-near/intents-connect';

import { isIntentOf } from '@/domains/markets/config/intents';
import {
  isOngoingExecution,
  progressOf,
} from '@/domains/borrow/stores/executionProgress';

/** How long after a failed list the next one is asked for. */
const RESTORE_RETRY_MS = 15_000;

/**
 * After a reload, looks once per connected wallet for a request of `intent`
 * on its way (an in-flight execution of this app, `isOngoingExecution`), as
 * `useRestoreBorrow` does, and hands it to `onRestore`. Only a list fetched
 * after this mount, and read while `idle`, is trusted (the SDK keeps the last
 * one per wallet).
 */
export const useRestoreManage = ({
  address,
  intents,
  idle,
  onRestore,
}: {
  address: string | undefined;
  /** `execution.metadata.intent`s to look for, such as `aave_repay`. */
  intents: readonly string[];
  /** Nothing is under way here, so a found request can be shown. */
  idle: boolean;
  onRestore: (execution: Execution) => void;
}) => {
  const found = useWalletExecutions({
    status: IN_FLIGHT_STATUSES,
    refreshIntervalMs: 0,
  });

  const checkedRef = useRef<string | undefined>(undefined);
  const latest = useRef({ onRestore, refresh: found.refresh });

  latest.current = { onRestore, refresh: found.refresh };

  const listable = found.status !== 'idle';

  useEffect(() => {
    if (
      address === undefined ||
      !listable ||
      !idle ||
      checkedRef.current === address
    ) {
      return undefined;
    }

    // The wallet changed or a request started here meanwhile: this list is
    // dropped, and a new one is read once nothing is under way again.
    let stale = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const check = async () => {
      const fresh: unknown = await latest.current
        .refresh()
        .catch(() => undefined);

      if (stale) {
        return;
      }

      // Unread: nothing is known yet, so it is asked again.
      if (!Array.isArray(fresh)) {
        timer = setTimeout(() => {
          void check();
        }, RESTORE_RETRY_MS);

        return;
      }

      checkedRef.current = address;

      const execution = (fresh as Execution[]).find(
        (candidate) =>
          isIntentOf(intents, candidate.metadata?.intent) &&
          isOngoingExecution(candidate, progressOf(address, candidate.id)),
      );

      if (execution) {
        latest.current.onRestore(execution);
      }
    };

    void check();

    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [address, listable, intents, idle]);
};
