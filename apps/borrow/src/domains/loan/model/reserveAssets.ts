import {
  isComingSoon,
  isReserveAvailable,
} from '@/domains/markets/utils/availability';
import { tokenAmountToUsd } from '@/domains/markets/utils/format';
import type {
  BorrowReserve,
  CollateralReserve,
  LendingMarket,
  MarketSnapshot,
} from '@/domains/markets/types';

import type { MarketPair } from './marketRows';

/**
 * The pair the form starts on, and what the pickers show while the wallet is
 * not connected: WETH collateral and USDC borrow. The artboard's default is
 * wstETH (line 1052), but 1Click does not deliver wstETH on Base or
 * Arbitrum; WETH is delivered on both and is Aave collateral on both
 * (decided in the feature review). Both are in the borrow action's tables
 * on Base and Arbitrum, so the pair is never "Coming soon" there (tested);
 * Polygon takes POL instead.
 */
export const DEFAULT_PAIR: MarketPair = { collateral: 'WETH', borrow: 'USDC' };

/**
 * Reserves and held assets are matched by symbol, in any case, so
 * Arbitrum's bridged `USDC.e` is not taken for USDC.
 */
export const sameSymbol = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/**
 * The reserve a held native token is supplied as: each market's native
 * token as its wrapped reserve (ETH as WETH, POL as WPOL), and BTC as
 * cbBTC, the BTC reserve the borrow action takes (decided in the feature
 * review). By lower-case symbol.
 */
const SUPPLIED_AS: Readonly<Record<string, string>> = {
  eth: 'WETH',
  pol: 'WPOL',
  btc: 'cbBTC',
};

/**
 * What a wallet holds to fund the `reserve` symbol, for copy: the native
 * token a reserve is supplied as (WETH as ETH, WPOL as POL, cbBTC as BTC),
 * else the reserve's own symbol.
 */
export const heldSymbolOf = (reserve: string): string =>
  Object.entries(SUPPLIED_AS)
    .find(([, supplied]) => sameSymbol(supplied, reserve))?.[0]
    .toUpperCase() ?? reserve;

/**
 * Whether a held `symbol` funds the `reserve` symbol as itself: the same
 * token, or a native token and the reserve Aave holds it as (ETH as WETH,
 * POL as WPOL, BTC as cbBTC).
 */
export const fundsAsItself = (reserve: string, symbol: string) => {
  const native = symbol.toLowerCase();

  return (
    sameSymbol(reserve, symbol) ||
    (Object.hasOwn(SUPPLIED_AS, native) &&
      sameSymbol(reserve, SUPPLIED_AS[native] ?? ''))
  );
};

/**
 * One token a picker offers from the market snapshots: a collateral or a
 * borrowable reserve, once per symbol, with the markets that list it.
 */
export type ReserveAsset = {
  symbol: string;
  decimals: number;
  /** The markets listing it, in snapshot order. */
  markets: LendingMarket[];
  /** One whole token in dollars, from the first listing market's oracle. */
  priceUsd: number;
  /**
   * The borrow action covers it on no chain: listed, but not pickable.
   * `markets` are then the markets listing it.
   */
  comingSoon?: true;
};

/**
 * The reserves of one kind across the snapshots, once per symbol (matched in
 * any case), with the markets that can take a new loan in it now. A symbol
 * the borrow action covers on no chain follows, marked `comingSoon`, with
 * the markets listing it. A symbol only unavailable for a reached cap is
 * left out, as before.
 */
export const reserveAssets = (
  snapshots: readonly MarketSnapshot[],
  reservesOf: (
    snapshot: MarketSnapshot,
  ) => readonly (CollateralReserve | BorrowReserve)[],
): ReserveAsset[] => {
  const assets: ReserveAsset[] = [];

  const add = (
    snapshot: MarketSnapshot,
    reserve: CollateralReserve | BorrowReserve,
    comingSoon: boolean,
  ) => {
    const known = assets.find(({ symbol }) =>
      sameSymbol(symbol, reserve.symbol),
    );

    if (known) {
      known.markets.push(snapshot.market);

      return;
    }

    assets.push({
      symbol: reserve.symbol,
      decimals: reserve.decimals,
      markets: [snapshot.market],
      priceUsd: tokenAmountToUsd({
        amount: 10n ** BigInt(reserve.decimals),
        decimals: reserve.decimals,
        priceBase: reserve.priceBase,
        baseCurrencyUnit: snapshot.baseCurrencyUnit,
      }),
      ...(comingSoon && { comingSoon: true as const }),
    });
  };

  snapshots.forEach((snapshot) => {
    reservesOf(snapshot).forEach((reserve) => {
      if (isReserveAvailable(reserve)) {
        add(snapshot, reserve, false);
      }
    });
  });

  // Covered somewhere, even if capped there: never "Coming soon".
  const covered = snapshots.flatMap((snapshot) =>
    reservesOf(snapshot).flatMap((reserve) =>
      isComingSoon(reserve) ? [] : [reserve.symbol],
    ),
  );

  snapshots.forEach((snapshot) => {
    reservesOf(snapshot).forEach((reserve) => {
      if (
        isComingSoon(reserve) &&
        !covered.some((symbol) => sameSymbol(symbol, reserve.symbol))
      ) {
        add(snapshot, reserve, true);
      }
    });
  });

  return assets;
};

/** Whether a reserve asset can be picked: not "Coming soon". */
export const isPickable = (asset: ReserveAsset): boolean =>
  asset.comingSoon !== true;

/** The pickable asset with `symbol` (any case), if any. */
export const pickableBySymbol = (
  assets: readonly ReserveAsset[],
  symbol: string,
): ReserveAsset | undefined =>
  assets.find((asset) => isPickable(asset) && sameSymbol(asset.symbol, symbol));

/** `assets`' decimals for `symbol`, else `fallback`. */
export const decimalsOf = (
  assets: readonly ReserveAsset[],
  symbol: string,
  fallback: number,
): number =>
  assets.find((asset) => sameSymbol(asset.symbol, symbol))?.decimals ??
  fallback;

/**
 * The borrow side of the pair, for the collateral picked. A loan is one
 * market, so the list holds only the assets some market lends against the
 * collateral (`collateralMarkets`, those taking it now), each with only
 * those markets; WPOL, on Polygon alone, never offers Arbitrum's USDT0.
 *
 * The collateral is never borrowed too (decided in the feature review): its
 * symbol is left out of the list. A wanted symbol the list does not offer
 * moves to the default, else the first pickable asset: at once when it
 * collides with the collateral (USDC held and listed as collateral, say),
 * otherwise once every market has settled, since one still loading may
 * offer it. Until then `asset` is `undefined`. The wanted symbol itself is
 * kept, so it comes back with a collateral that can borrow it.
 */
export const pickBorrowAsset = ({
  borrowable,
  borrowSymbol,
  collateralSymbol,
  collateralMarkets,
  marketsSettled,
}: {
  /** Every borrowable reserve asset (`reserveAssets`). */
  borrowable: readonly ReserveAsset[];
  borrowSymbol: string;
  collateralSymbol: string;
  /** The markets that take the collateral now. */
  collateralMarkets: readonly LendingMarket[];
  marketsSettled: boolean;
}): { borrowAssets: ReserveAsset[]; asset: ReserveAsset | undefined } => {
  const lending = new Set(collateralMarkets.map(({ id }) => id));

  const borrowAssets = borrowable.flatMap((asset): ReserveAsset[] => {
    if (sameSymbol(asset.symbol, collateralSymbol)) {
      return [];
    }

    const markets = asset.markets.filter(({ id }) => lending.has(id));

    return markets.length > 0 ? [{ ...asset, markets }] : [];
  });

  const bySymbol = (wanted: string) => pickableBySymbol(borrowAssets, wanted);

  const asset =
    bySymbol(borrowSymbol) ??
    (marketsSettled || sameSymbol(borrowSymbol, collateralSymbol)
      ? (bySymbol(DEFAULT_PAIR.borrow) ?? borrowAssets.find(isPickable))
      : undefined);

  return { borrowAssets, asset };
};

/**
 * The markets taking `symbol` as collateral now: its reserve asset's, unless
 * it is "Coming soon" or not listed.
 */
export const collateralMarketsOf = (
  collateralAssets: readonly ReserveAsset[],
  symbol: string,
): LendingMarket[] => pickableBySymbol(collateralAssets, symbol)?.markets ?? [];
