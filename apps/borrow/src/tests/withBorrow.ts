/** `path` with the Borrow section on (`?borrow=true`, `utils/borrowSection.ts`). */
export const withBorrow = (path: string) =>
  `${path}${path.includes('?') ? '&' : '?'}borrow=true`;
