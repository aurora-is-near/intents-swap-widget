import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect } from 'react';

import { usePositionManagement } from '../../hooks/usePositionManagement';
import { usePositions } from '../../hooks/usePositions';
import { applySettled } from '../../model/optimistic';
import {
  nextExpiry,
  pruneSettled,
  useSettledOperations,
} from '../../stores/settledOperations';
import { PositionsView } from './PositionsView';

/**
 * The My positions tab: the user's loans (`usePositions`), as this tab
 * knows them (a loan repaid or withdrawn here shows so before vaults.fyi
 * catches up, `applySettled`), with Repay and Withdraw
 * (`usePositionManagement`). The route's `position` search param picks the
 * loan shown; picking another replaces the history entry, so Back leaves
 * the tab rather than stepping through picks.
 */
export function PositionsPage() {
  const { status, positions, partial, refetch } = usePositions();
  const { position } = useSearch({ strict: false });
  const navigate = useNavigate();
  const settled = useSettledOperations();
  const shown = applySettled(positions, settled);
  const agreed = shown.agreedRepaid.join(',');
  const superseded = shown.supersededWithdrawn.join(',');

  const select = (id: string) => {
    void navigate({
      to: '/positions',
      search: { position: id },
      replace: true,
      resetScroll: false,
    });
  };

  const manage = usePositionManagement({ onSelect: select });

  // A read agrees with a repaid mark, shows a new loan where collateral was
  // withdrawn, or a mark is old: it goes.
  useEffect(() => {
    pruneSettled({
      repaid: agreed ? agreed.split(',') : [],
      withdrawn: superseded ? superseded.split(',') : [],
    });
  }, [agreed, superseded]);

  // Reads that bring nothing new render nothing, so an old mark is dropped by
  // the clock.
  useEffect(() => {
    const expiry = nextExpiry(settled);

    if (expiry === undefined) {
      return undefined;
    }

    const timer = setTimeout(
      () => pruneSettled({ repaid: [], withdrawn: [] }),
      Math.max(0, expiry - Date.now()),
    );

    return () => clearTimeout(timer);
  }, [settled]);

  return (
    <>
      <PositionsView
        manage={manage}
        partial={partial}
        positions={shown.positions}
        refetch={refetch}
        selectedId={position}
        status={status}
        onSelect={select}
      />
      {manage.dialogs}
    </>
  );
}
