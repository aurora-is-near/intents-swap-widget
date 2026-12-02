import { IN_FLIGHT_STATUSES } from '@aurora-is-near/intents-connect';
import { useWalletExecutions } from '@aurora-is-near/intents-connect/react';
import { useEffect, useRef } from 'react';
import type { Execution } from '@aurora-is-near/intents-connect';

import {
  isOngoingExecution,
  progressOf,
} from '@/domains/borrow/stores/executionProgress';

/**
 * After a reload, looks once per connected wallet for a request of `intent`
 * on its way (an in-flight execution of this app, `isOngoingExecution`), as
 * `useRestoreBorrow` does, and hands it to `onRestore`. Only a list fetched
 * after this mount is trusted (the SDK keeps the last one per wallet).
 */
export const useRestoreManage = ({
  address,
  intent,
  idle,
  onRestore,
}: {
  address: string | undefined;
  /** `execution.metadata.intent`, such as `aave_repay`. */
  intent: string;
  /** Nothing is under way here, so a found request can be shown. */
  idle: boolean;
  onRestore: (execution: Execution) => void;
}) => {
  const found = useWalletExecutions({
    status: IN_FLIGHT_STATUSES,
    refreshIntervalMs: 0,
  });

  const checkedRef = useRef<string | undefined>(undefined);
  const latest = useRef({ address, idle, onRestore, refresh: found.refresh });

  latest.current = { address, idle, onRestore, refresh: found.refresh };

  const listable = found.status !== 'idle';

  useEffect(() => {
    if (address === undefined || !listable || checkedRef.current === address) {
      return;
    }

    checkedRef.current = address;

    void latest.current.refresh().then((fresh) => {
      if (
        !Array.isArray(fresh) ||
        latest.current.address !== address ||
        !latest.current.idle
      ) {
        return;
      }

      const execution: Execution | undefined = fresh.find(
        (candidate) =>
          candidate.metadata?.intent === intent &&
          isOngoingExecution(candidate, progressOf(address, candidate.id)),
      );

      if (execution) {
        latest.current.onRestore(execution);
      }
    });
  }, [address, listable, intent]);
};
