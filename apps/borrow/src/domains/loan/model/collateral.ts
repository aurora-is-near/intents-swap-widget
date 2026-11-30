import { isReserveAvailable } from '@/domains/markets/utils/availability';
import type {
  CollateralReserve,
  MarketSnapshot,
} from '@/domains/markets/types';

import { DEFAULT_PAIR, fundsAsItself } from './reserveAssets';

/*
 * Which Aave collateral a held asset funds: the same asset when the market
 * lists it as collateral, or a native token as the reserve it is supplied
 * as (ETH as WETH, POL as WPOL, BTC as cbBTC). Nothing else is supplied, and
 * nothing is converted first: the Supply picker offers only held assets some
 * market takes this way (`supplyFunding`).
 */

export type CollateralChoice = {
  reserve: CollateralReserve;
};

/**
 * The collateral `fundingSymbol` is supplied as in `market`: a reserve the
 * market lists and can take now that the asset funds as itself. `undefined`
 * otherwise (not listed, or capped), so the asset cannot fund a loan there.
 */
export const collateralFor = (
  fundingSymbol: string,
  market: MarketSnapshot,
): CollateralChoice | undefined => {
  const reserve = market.collateral.find(
    (candidate) =>
      fundsAsItself(candidate.symbol, fundingSymbol) &&
      isReserveAvailable(candidate),
  );

  return reserve ? { reserve } : undefined;
};

/**
 * The collateral symbol a funding asset is read for across the markets: the
 * reserve the first market that takes it supplies it as (a native token as
 * its wrapped reserve), else the default, WETH, while no market does.
 */
export const collateralSymbolFor = (
  fundingSymbol: string,
  snapshots: readonly MarketSnapshot[],
): string =>
  snapshots
    .map((snapshot) => collateralFor(fundingSymbol, snapshot))
    .find((choice) => choice !== undefined)?.reserve.symbol ??
  DEFAULT_PAIR.collateral;
