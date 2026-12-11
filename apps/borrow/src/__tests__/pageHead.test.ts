import { createMemoryHistory } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';

import { headOf, NOT_FOUND_HEAD } from '@/pageHead';
import { createAppRouter, inBorrowSection } from '@/router';
import { withBorrow } from '@/tests/withBorrow';

const headAt = async (path: string) => {
  const router = createAppRouter(
    createMemoryHistory({ initialEntries: [path] }),
  );

  await router.load();

  return headOf(router.state.matches);
};

describe('page heads', () => {
  it('indexes New loan, with its own title and description', async () => {
    const head = await headAt(withBorrow('/'));

    expect(head.title).toBe('One click borrow · Aurora Borrow');
    expect(head.description).toContain('Aurora Borrow');
    expect(head.noindex).toBeUndefined();
  });

  it('indexes Swap, with its own title and description', async () => {
    const head = await headAt('/swap');

    expect(head.title).toBe('Swap · Aurora Borrow');
    expect(head.description).toContain('one signed intent');
    expect(head.noindex).toBeUndefined();
  });

  it('keeps /positions out of search', async () => {
    expect(await headAt(withBorrow('/positions'))).toEqual({
      title: 'My positions · Aurora Borrow',
      noindex: true,
    });
  });

  it('gives / and /positions the Swap page’s head with Borrow off, as prerendered', async () => {
    expect((await headAt('/')).title).toBe('Swap · Aurora Borrow');
    expect((await headAt('/positions')).title).toBe('Swap · Aurora Borrow');
  });

  it('tells the Borrow section’s paths, which the build prerenders as Swap', () => {
    const router = createAppRouter(createMemoryHistory());

    expect(inBorrowSection(router, '/')).toBe(true);
    expect(inBorrowSection(router, '/positions')).toBe(true);
    expect(inBorrowSection(router, '/swap')).toBe(false);
  });

  it('falls back to the not-found head with no matched route', () => {
    expect(headOf([])).toBe(NOT_FOUND_HEAD);
  });
});
