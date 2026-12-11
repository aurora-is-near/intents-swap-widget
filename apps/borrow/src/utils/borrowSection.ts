/**
 * The Borrow section (New loan, My positions) and the header's Swap / Borrow
 * nav are behind `?borrow=true`. Without it, or with `?borrow=false`, the app
 * is the Swap page alone: the nav is hidden and the Borrow routes go to
 * `/swap`. Once on, every link keeps the param (`retainSearchParams` on the
 * root route), so it holds as the person moves around.
 */
export const BORROW_PARAM = 'borrow';

/** A `borrow` search value, as the router parses it (`true`) or raw (`'true'`). */
export const isBorrowOn = (value: unknown): boolean =>
  value === true || value === 'true';

/** From a URL's query string, before the router runs (`main.tsx`). */
export const isBorrowOnInQuery = (query: string): boolean =>
  isBorrowOn(new URLSearchParams(query).get(BORROW_PARAM));
