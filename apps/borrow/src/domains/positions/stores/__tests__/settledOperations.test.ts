import { afterEach, describe, expect, it } from 'vitest';

import { fakeLoan, fakeRepaidLoan } from '@/tests/fakePositions';

import { applySettled } from '../../model/optimistic';
import {
  clearSettled,
  isSettledOperations,
  markWithdrawn,
  nextExpiry,
  pruneSettled,
  SETTLED_MAX_AGE_MS,
} from '../settledOperations';
import type { SettledOperations } from '../settledOperations';

afterEach(() => {
  clearSettled();
  sessionStorage.clear();
});

/** What the store wrote, as a reload would read it. */
const settledNow = (): SettledOperations =>
  JSON.parse(sessionStorage.getItem('aurora-borrow-settled') ?? '{}');

const MARK = { amountLabel: '0.25 WETH', recipientLabel: 'your wallet' };

describe('settled operations', () => {
  it('hides a loan withdrawn here, and keeps its mark until dismissed', () => {
    const loan = fakeRepaidLoan();

    markWithdrawn(loan.id, MARK);

    expect(applySettled([loan], settledNow()).positions).toEqual([]);

    pruneSettled({ withdrawn: [] });

    expect(settledNow().withdrawn[loan.id]).toBeDefined();

    pruneSettled({ withdrawn: [loan.id] });

    expect(settledNow().withdrawn[loan.id]).toBeUndefined();
  });

  it('shows a new loan opened where collateral was withdrawn, and drops the mark', () => {
    const loan = fakeLoan();

    markWithdrawn(loan.id, MARK);

    const { positions, supersededWithdrawn } = applySettled(
      [loan],
      settledNow(),
    );

    expect(positions).toEqual([loan]);
    expect(supersededWithdrawn).toEqual([loan.id]);
  });

  it('ignores an old mark before it is pruned', () => {
    const loan = fakeRepaidLoan();

    markWithdrawn(loan.id, MARK, 0);

    expect(
      applySettled([loan], settledNow(), SETTLED_MAX_AGE_MS + 1).positions,
    ).toEqual([loan]);
  });

  it('accepts only marks it could have written', () => {
    const withdrawn = {
      a: { at: 1, amountLabel: '1 WETH', recipientLabel: 'your wallet' },
    };

    expect(isSettledOperations({ withdrawn })).toBe(true);
    // What an earlier version wrote, with repaid marks beside.
    expect(isSettledOperations({ repaid: { a: { at: 1 } }, withdrawn })).toBe(
      true,
    );
    expect(isSettledOperations({ withdrawn: null })).toBe(false);
    expect(isSettledOperations({ withdrawn: { a: { at: 1 } } })).toBe(false);
    expect(isSettledOperations(undefined)).toBe(false);
  });

  it('says when the oldest mark expires', () => {
    expect(nextExpiry({ withdrawn: {} })).toBeUndefined();
    expect(
      nextExpiry({
        withdrawn: { a: { ...MARK, at: 50 }, b: { ...MARK, at: 20 } },
      }),
    ).toBe(20 + SETTLED_MAX_AGE_MS);
  });

  it('drops marks once they are old', () => {
    markWithdrawn('old', MARK, 0);
    pruneSettled({ withdrawn: [] }, SETTLED_MAX_AGE_MS + 1);

    expect(settledNow().withdrawn.old).toBeUndefined();
  });
});
