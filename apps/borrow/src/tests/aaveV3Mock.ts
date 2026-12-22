import { createFakeAdapter } from './fakeMarkets';

/**
 * A stand-in for `@/domains/markets/aaveV3` that keeps App-level tests off the
 * network: `createAaveV3Adapter` returns the shared fake adapter, which lists
 * Base and Arbitrum with fixed WETH / USDC snapshots (`FAKE_SNAPSHOTS`), so
 * the New loan tab shows real cards without any request.
 *
 * `vi.mock` is hoisted per file, so each test file keeps its own call:
 * `vi.mock('@/domains/markets/aaveV3', async () => (await import('@/tests/aaveV3Mock')).createAaveV3Mock())`.
 */
export const createAaveV3Mock = () => ({
  createAaveV3Adapter: () => createFakeAdapter({ id: 'aave-v3' }),
});

/**
 * A stand-in for `@/domains/markets/morphoBlue`, for the same files: an
 * adapter that lists no markets, so the fake Aave markets are the only ones
 * and nothing reads Base.
 *
 * `vi.mock('@/domains/markets/morphoBlue', async () => (await import('@/tests/aaveV3Mock')).createMorphoBlueMock())`.
 */
export const createMorphoBlueMock = () => ({
  createMorphoBlueAdapter: () =>
    createFakeAdapter({ id: 'morpho-blue', listMarkets: async () => [] }),
});
