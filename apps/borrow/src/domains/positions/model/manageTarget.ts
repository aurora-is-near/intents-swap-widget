import type { Address } from 'viem';

import type {
  BorrowReserve,
  CollateralReserve,
  LendingMarket,
  LendingMarketAdapter,
  MarketSnapshot,
} from '@/domains/markets/types';

import type { LoanPosition } from '../types';

/**
 * A loan as the market it can be managed in: the adapter and market Borrow
 * reads it from, and the market's reserves it is in. Repay needs `debt` (a
 * repaid loan has none); withdraw needs `collateral`.
 */
export type ManageTarget = {
  adapter: LendingMarketAdapter;
  market: LendingMarket;
  debt?: BorrowReserve;
  collateral: CollateralReserve;
  /** More can be supplied: the reserve is not closed (frozen, LTV 0, …). */
  suppliable: boolean;
  /**
   * Every reserve of the market a loan can owe, closed to new loans or not:
   * a withdraw checks none is still owed.
   */
  debtAssets: Address[];
};

const sameAddress = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/**
 * Matches a loan to a market snapshot and its reserves: the market by its id
 * (`LendingMarket.id`, the loan's `marketId`), each reserve by token address
 * in any case. Only loans Borrow can manage (`manageable`) are matched.
 * `undefined` when it can't be managed here:
 * - its market's snapshot is not read, or no adapter serves it;
 * - it has more than one collateral or debt reserve (loans Borrow opens have
 *   one of each);
 * - a reserve is not one of the market's (not delivered by 1Click, or
 *   paused).
 *
 * A reserve closed to new loans still matches: its debt can be repaid and its
 * collateral withdrawn, but no more supplied (`suppliable`).
 */
export const resolveManageTarget = (
  position: LoanPosition,
  snapshots: readonly MarketSnapshot[],
  adapters: readonly LendingMarketAdapter[],
): ManageTarget | undefined => {
  const snapshot = snapshots.find(
    ({ market }) => market.id === position.marketId,
  );

  const adapter =
    snapshot && adapters.find(({ id }) => id === snapshot.market.provider);

  if (!position.manageable || !snapshot || !adapter) {
    return undefined;
  }

  if (position.collateral.length !== 1 || position.debt.length > 1) {
    return undefined;
  }

  const [collateralAsset] = position.collateral;
  const [debtAsset] = position.debt;

  const isCollateral = ({ asset }: CollateralReserve) =>
    sameAddress(asset, collateralAsset!.address);

  const open = snapshot.collateral.find(isCollateral);
  const collateral = open ?? snapshot.closed?.collateral.find(isCollateral);
  const debts = [
    ...snapshot.borrowable,
    ...(snapshot.closed?.borrowable ?? []),
  ];

  const borrow =
    debtAsset &&
    debts.find(({ asset }) => sameAddress(asset, debtAsset.address));

  if (!collateral || (debtAsset && !borrow)) {
    return undefined;
  }

  return {
    adapter,
    market: snapshot.market,
    collateral,
    suppliable: open !== undefined,
    debtAssets: debts.map(({ asset }) => asset),
    ...(borrow && { debt: borrow }),
  };
};
