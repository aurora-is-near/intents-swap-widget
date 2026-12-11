import { useSearch } from '@tanstack/react-router';

/** Whether the Borrow section is on (`?borrow=true`, `utils/borrowSection.ts`). */
export const useBorrowOn = (): boolean =>
  useSearch({ strict: false, select: (search) => search.borrow === true });
