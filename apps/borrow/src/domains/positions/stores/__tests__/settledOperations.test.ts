import { afterEach, describe, expect, it } from 'vitest';

import { fakeLoan, fakeRepaidLoan } from '@/tests/fakePositions';

import { applySettled } from '../../model/optimistic';
import {
  clearSettled,
  isSettledOperations,
  markRepaid,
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

describe('settled operations', () => {
  it('shows a loan repaid here with no debt until a read agrees', () => {
    const loan = fakeLoan();

    markRepaid(loan.id);

    const { positions, agreedRepaid } = applySettled([loan], settledNow());

    expect(positions[0]).toMatchObject({
      status: 'repaid',
      debt: [],
      debtUsd: 0,
    });
    expect(agreedRepaid).toEqual([]);

    const read = fakeRepaidLoan({ id: loan.id });

    expect(applySettled([read], settledNow()).agreedRepaid).toEqual([loan.id]);
  });

  it('hides a loan withdrawn here, and keeps its mark until dismissed', () => {
    const loan = fakeRepaidLoan();

    markWithdrawn(loan.id, {
      amountLabel: '0.25 WETH',
      recipientLabel: 'your wallet',
    });

    expect(applySettled([loan], settledNow()).positions).toEqual([]);

    pruneSettled({ repaid: [], withdrawn: [] });

    expect(settledNow().withdrawn[loan.id]).toBeDefined();

    pruneSettled({ repaid: [], withdrawn: [loan.id] });

    expect(settledNow().withdrawn[loan.id]).toBeUndefined();
  });

  it('shows a new loan opened where collateral was withdrawn, and drops the mark', () => {
    const loan = fakeLoan();

    markWithdrawn(loan.id, {
      amountLabel: '0.25 WETH',
      recipientLabel: 'your wallet',
    });

    const { positions, supersededWithdrawn } = applySettled(
      [loan],
      settledNow(),
    );

    expect(positions).toEqual([loan]);
    expect(supersededWithdrawn).toEqual([loan.id]);
  });

  it('keeps a loan repaid and withdrawn here hidden while the read is stale', () => {
    const loan = fakeLoan();

    markRepaid(loan.id);
    markWithdrawn(loan.id, {
      amountLabel: '0.25 WETH',
      recipientLabel: 'your wallet',
    });

    // Still the old debt.
    expect(applySettled([loan], settledNow())).toEqual({
      positions: [],
      agreedRepaid: [],
      supersededWithdrawn: [],
    });

    // Caught up with the repay: the repaid mark goes.
    const { positions, agreedRepaid } = applySettled(
      [fakeRepaidLoan({ id: loan.id })],
      settledNow(),
    );

    expect(positions).toEqual([]);
    expect(agreedRepaid).toEqual([loan.id]);

    pruneSettled({ repaid: agreedRepaid, withdrawn: [] });

    // So debt after that is a new loan.
    expect(applySettled([loan], settledNow()).positions).toEqual([loan]);
  });

  it('ignores an old mark before it is pruned', () => {
    const repaidHere = fakeLoan();
    const withdrawnHere = fakeRepaidLoan();

    markRepaid(repaidHere.id, 0);
    markWithdrawn(
      withdrawnHere.id,
      { amountLabel: '0.25 WETH', recipientLabel: 'your wallet' },
      0,
    );

    expect(
      applySettled(
        [repaidHere, withdrawnHere],
        settledNow(),
        SETTLED_MAX_AGE_MS + 1,
      ).positions,
    ).toEqual([repaidHere, withdrawnHere]);
  });

  it('accepts only marks it could have written', () => {
    const withdrawn = {
      a: { at: 1, amountLabel: '1 WETH', recipientLabel: 'your wallet' },
    };

    expect(isSettledOperations({ repaid: { a: { at: 1 } }, withdrawn })).toBe(
      true,
    );
    expect(isSettledOperations({ repaid: null, withdrawn: null })).toBe(false);
    expect(isSettledOperations({ repaid: { a: {} }, withdrawn: {} })).toBe(
      false,
    );
    expect(
      isSettledOperations({ repaid: {}, withdrawn: { a: { at: 1 } } }),
    ).toBe(false);
    expect(isSettledOperations(undefined)).toBe(false);
  });

  it('says when the oldest mark expires', () => {
    const mark = { amountLabel: '1 WETH', recipientLabel: 'your wallet' };

    expect(nextExpiry({ repaid: {}, withdrawn: {} })).toBeUndefined();
    expect(
      nextExpiry({
        repaid: { a: { at: 50 } },
        withdrawn: { b: { ...mark, at: 20 } },
      }),
    ).toBe(20 + SETTLED_MAX_AGE_MS);
  });

  it('drops marks once they are old', () => {
    markRepaid('old', 0);
    pruneSettled({ repaid: [], withdrawn: [] }, SETTLED_MAX_AGE_MS + 1);

    expect(settledNow().repaid.old).toBeUndefined();
  });
});
