import { useSyncExternalStore } from 'react';

/**
 * What this tab saw settle on My positions, which vaults.fyi may not show
 * yet (it indexes with a lag): loans repaid in full, and loans whose
 * collateral was withdrawn. Kept in sessionStorage, so a reload in the same
 * tab still shows them, and dropped once a read agrees or they are old.
 */

export type RepaidMark = { at: number };

export type WithdrawnMark = {
  at: number;
  /** "0.25 WETH", as the Withdrawn card says it. */
  amountLabel: string;
  /** "your wallet 0x7a3f…9c21", or the address typed. */
  recipientLabel: string;
};

export type SettledOperations = {
  repaid: Readonly<Record<string, RepaidMark>>;
  withdrawn: Readonly<Record<string, WithdrawnMark>>;
};

const STORAGE_KEY = 'aurora-borrow-settled';

/** A mark outlives the positions read's lag by a wide margin, then goes. */
export const SETTLED_MAX_AGE_MS = 10 * 60_000;

const EMPTY: SettledOperations = { repaid: {}, withdrawn: {} };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isRepaidMark = (value: unknown) =>
  isRecord(value) && typeof value.at === 'number';

const isWithdrawnMark = (value: unknown) =>
  isRecord(value) &&
  typeof value.at === 'number' &&
  typeof value.amountLabel === 'string' &&
  typeof value.recipientLabel === 'string';

/** Checks what storage holds: another version may have written it. */
export const isSettledOperations = (
  value: unknown,
): value is SettledOperations =>
  isRecord(value) &&
  isRecord(value.repaid) &&
  isRecord(value.withdrawn) &&
  Object.values(value.repaid).every(isRepaidMark) &&
  Object.values(value.withdrawn).every(isWithdrawnMark);

const read = (): SettledOperations => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : undefined;

    return isSettledOperations(parsed) ? parsed : EMPTY;
  } catch {
    return EMPTY;
  }
};

let current: SettledOperations | undefined;
const listeners = new Set<() => void>();

const snapshot = () => {
  current ??= read();

  return current;
};

const write = (next: SettledOperations) => {
  current = next;

  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the marks live for this page only.
  }

  listeners.forEach((listener) => listener());
};

/** Marks `positionId` repaid in full. */
export const markRepaid = (positionId: string, now = Date.now()) => {
  const settled = snapshot();

  write({
    ...settled,
    repaid: { ...settled.repaid, [positionId]: { at: now } },
  });
};

/** Marks `positionId`'s collateral withdrawn. */
export const markWithdrawn = (
  positionId: string,
  mark: Omit<WithdrawnMark, 'at'>,
  now = Date.now(),
) => {
  const settled = snapshot();

  write({
    ...settled,
    withdrawn: { ...settled.withdrawn, [positionId]: { ...mark, at: now } },
  });
};

/** Drops the marks of `positionIds` (a read agreed), or those too old. */
export const pruneSettled = (
  agreed: { repaid: readonly string[]; withdrawn: readonly string[] },
  now = Date.now(),
) => {
  const settled = snapshot();
  const keep = <T extends { at: number }>(
    marks: Readonly<Record<string, T>>,
    drop: readonly string[],
  ) =>
    Object.fromEntries(
      Object.entries(marks).filter(
        ([id, { at }]) => !drop.includes(id) && now - at < SETTLED_MAX_AGE_MS,
      ),
    );

  const next = {
    repaid: keep(settled.repaid, agreed.repaid),
    withdrawn: keep(settled.withdrawn, agreed.withdrawn),
  };

  if (
    Object.keys(next.repaid).length !== Object.keys(settled.repaid).length ||
    Object.keys(next.withdrawn).length !== Object.keys(settled.withdrawn).length
  ) {
    write(next);
  }
};

/** When the oldest mark expires; `undefined` with none. */
export const nextExpiry = ({
  repaid,
  withdrawn,
}: SettledOperations): number | undefined => {
  const marks = [...Object.values(repaid), ...Object.values(withdrawn)];

  return marks.length === 0
    ? undefined
    : Math.min(...marks.map(({ at }) => at)) + SETTLED_MAX_AGE_MS;
};

/**
 * Drops every mark: a borrow just went through, so a loan in a market where
 * one was repaid or withdrawn here may be new, and the reads are trusted
 * again. Also for tests.
 */
export const clearSettled = () => write(EMPTY);

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => listeners.delete(listener);
};

export const useSettledOperations = (): SettledOperations =>
  useSyncExternalStore(subscribe, snapshot, () => EMPTY);
