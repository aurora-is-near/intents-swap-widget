import { SETTLED_MAX_AGE_MS } from '../stores/settledOperations';
import type { SettledOperations } from '../stores/settledOperations';
import type { LoanPosition } from '../types';

/**
 * The loans as this tab knows them to be: one repaid in full here shows with
 * no debt until vaults.fyi catches up, and one whose collateral was
 * withdrawn here is gone. Also says which marks a read has made moot, so
 * they can be dropped (`pruneSettled`):
 *
 * - `agreedRepaid`: the read shows the loan repaid too.
 * - `supersededWithdrawn`: the read shows debt where collateral was
 *   withdrawn, with no fresh repaid mark to say the debt is the old one, not
 *   caught up yet. A withdraw needs the debt cleared first, so that is a new
 *   loan in the same market (the same id: same network, market and
 *   intermediary), which is shown, not hidden.
 *
 * A withdrawn mark otherwise stays until it is dismissed or old: it is what
 * the Withdrawn card shows. A mark older than `SETTLED_MAX_AGE_MS` is
 * ignored even before it is pruned, so a page left open never keeps hiding
 * a loan.
 */
export const applySettled = (
  positions: readonly LoanPosition[],
  { repaid, withdrawn }: SettledOperations,
  now = Date.now(),
): {
  positions: LoanPosition[];
  agreedRepaid: string[];
  supersededWithdrawn: string[];
} => {
  const agreedRepaid: string[] = [];
  const supersededWithdrawn: string[] = [];
  const fresh = (mark: { at: number } | undefined) =>
    mark !== undefined && now - mark.at < SETTLED_MAX_AGE_MS;

  const shown = positions.flatMap((position): LoanPosition[] => {
    if (fresh(withdrawn[position.id])) {
      if (position.debt.length === 0) {
        // The read caught up with the repay, so any debt after it is new.
        agreedRepaid.push(position.id);

        return [];
      }

      // Repaid here too: the old debt, not caught up yet.
      if (fresh(repaid[position.id])) {
        return [];
      }

      supersededWithdrawn.push(position.id);

      return [position];
    }

    if (!fresh(repaid[position.id])) {
      return [position];
    }

    if (position.status === 'repaid') {
      agreedRepaid.push(position.id);

      return [position];
    }

    return [
      {
        ...position,
        debt: [],
        debtUsd: 0,
        ltv: 0,
        health: null,
        liquidationPrice: null,
        interestPerYearUsd: null,
        status: 'repaid',
      },
    ];
  });

  return { positions: shown, agreedRepaid, supersededWithdrawn };
};
