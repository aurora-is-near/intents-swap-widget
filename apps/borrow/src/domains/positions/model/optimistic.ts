import { SETTLED_MAX_AGE_MS } from '../stores/settledOperations';
import type { SettledOperations } from '../stores/settledOperations';
import type { LoanPosition } from '../types';

/**
 * The loans as this tab knows them to be: one whose collateral was withdrawn
 * here is gone, even from a read taken before the withdraw landed. Also says
 * which marks a read has made moot, so they can be dropped (`pruneSettled`):
 *
 * - `supersededWithdrawn`: the read shows debt where collateral was
 *   withdrawn. A withdraw needs the debt cleared first, so that is a new loan
 *   in the same market (the same id: same market and intermediary), which is
 *   shown, not hidden.
 *
 * A withdrawn mark otherwise stays until it is dismissed or old: it is what
 * the Withdrawn card shows. A mark older than `SETTLED_MAX_AGE_MS` is
 * ignored even before it is pruned, so a page left open never keeps hiding
 * a loan.
 */
export const applySettled = (
  positions: readonly LoanPosition[],
  { withdrawn }: SettledOperations,
  now = Date.now(),
): {
  positions: LoanPosition[];
  supersededWithdrawn: string[];
} => {
  const supersededWithdrawn: string[] = [];
  const fresh = (mark: { at: number } | undefined) =>
    mark !== undefined && now - mark.at < SETTLED_MAX_AGE_MS;

  const shown = positions.flatMap((position): LoanPosition[] => {
    if (!fresh(withdrawn[position.id])) {
      return [position];
    }

    if (position.debt.length === 0) {
      return [];
    }

    supersededWithdrawn.push(position.id);

    return [position];
  });

  return { positions: shown, supersededWithdrawn };
};
