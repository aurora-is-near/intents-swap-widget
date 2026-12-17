import { formatUnits } from 'viem';
import type { Address } from 'viem';

import { tokenAmountToUsd } from '@/domains/markets/utils/format';
import type {
  BorrowReserve,
  CollateralReserve,
  MarketSnapshot,
  MarketUserPosition,
} from '@/domains/markets/types';

import { liquidationPriceOf } from './liquidationPrice';
import { byUsdDescending, sumUsd } from './reserves';
import { loanStatus } from './status';
import type { LoanPosition, PositionAsset } from '../types';

/**
 * Collateral without debt worth less than this, in dollars, is dust, not a
 * loan: what accrues while a withdraw of the exact balance is signed (a few
 * wei of interest) stays supplied, and is worth less than any withdraw of
 * it would cost.
 */
export const DUST_COLLATERAL_USD = 0.01;

const sameAddress = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/** Every reserve of the snapshot a loan can be in: open or closed to new loans. */
const reservesOf = (snapshot: MarketSnapshot) => ({
  collateral: [...snapshot.collateral, ...(snapshot.closed?.collateral ?? [])],
  borrowable: [...snapshot.borrowable, ...(snapshot.closed?.borrowable ?? [])],
});

/**
 * The reserve addresses a position read asks for: every collateral and
 * borrowable reserve of the snapshot, each once.
 */
export const positionAssetsOf = (snapshot: MarketSnapshot): Address[] => {
  const { collateral, borrowable } = reservesOf(snapshot);
  const assets = new Map<string, Address>();

  [...collateral, ...borrowable].forEach(({ asset }) => {
    assets.set(asset.toLowerCase(), asset);
  });

  return [...assets.values()];
};

type Reserve = Pick<
  CollateralReserve | BorrowReserve,
  'asset' | 'symbol' | 'decimals' | 'priceBase'
>;

const toAsset = (
  snapshot: MarketSnapshot,
  reserve: Reserve,
  atomic: bigint,
): PositionAsset => ({
  id: `${snapshot.market.id}:${reserve.asset.toLowerCase()}`,
  address: reserve.asset.toLowerCase(),
  symbol: reserve.symbol,
  amount: Number(formatUnits(atomic, reserve.decimals)),
  decimals: reserve.decimals,
  atomic,
  usd: tokenAmountToUsd({
    amount: atomic,
    decimals: reserve.decimals,
    priceBase: reserve.priceBase,
    baseCurrencyUnit: snapshot.baseCurrencyUnit,
  }),
});

/**
 * `figure` averaged over the reserves by their dollar value; `null` with
 * nothing to weigh.
 */
const usdWeighted = <T extends { usd: number }>(
  items: readonly T[],
  figure: (item: T) => number,
): number | null => {
  const total = items.reduce((sum, { usd }) => sum + usd, 0);

  return total > 0
    ? items.reduce((sum, item) => sum + figure(item) * item.usd, 0) / total
    : null;
};

/** Debt over collateral, 0 with no debt; `null` with debt and no collateral. */
const ltvOf = (collateralUsd: number, debtUsd: number): number | null => {
  if (debtUsd <= 0) {
    return 0;
  }

  return collateralUsd > 0 ? debtUsd / collateralUsd : null;
};

/**
 * `owner`'s loan in the snapshot's market, from a position read of its
 * reserves (`positionAssetsOf`), or `null` when it holds nothing (or only
 * dust: no debt, and collateral under `DUST_COLLATERAL_USD`).
 *
 * Collateral is every reserve with a supplied balance: the intermediary
 * supplies only for Borrow's loans. Debt is every reserve with variable
 * debt. Dollar values come from the snapshot's oracle prices, and the risk
 * figures from its reserves: the liquidation LTV is the collateral's
 * liquidation thresholds weighted by value, as Aave computes it, and the
 * health factor `collateral × liquidation LTV / debt`.
 */
export const toLoanPosition = (
  snapshot: MarketSnapshot,
  owner: string,
  read: MarketUserPosition,
): LoanPosition | null => {
  const { market } = snapshot;
  const reserves = reservesOf(snapshot);
  const find = <R extends Reserve>(list: readonly R[], asset: string) =>
    list.find((reserve) => sameAddress(reserve.asset, asset));

  const collateral = read.reserves.flatMap(({ asset, supplied }) => {
    const reserve =
      find(reserves.collateral, asset) ?? find(reserves.borrowable, asset);

    return reserve && supplied > 0n
      ? [
          {
            asset: toAsset(snapshot, reserve, supplied),
            liquidationLtv:
              'liquidationLtvBps' in reserve
                ? reserve.liquidationLtvBps / 10_000
                : 0,
          },
        ]
      : [];
  });

  const debt = read.reserves.flatMap(({ asset, variableDebt }) => {
    const reserve = find(reserves.borrowable, asset);

    return reserve && variableDebt > 0n
      ? [
          {
            asset: toAsset(snapshot, reserve, variableDebt),
            apr: reserve.variableBorrowApr,
          },
        ]
      : [];
  });

  if (collateral.length === 0 && debt.length === 0) {
    return null;
  }

  const collateralAssets = byUsdDescending(
    collateral.map(({ asset }) => asset),
  );

  const debtAssets = byUsdDescending(debt.map(({ asset }) => asset));
  const collateralUsd = sumUsd(collateralAssets);
  const debtUsd = sumUsd(debtAssets);

  if (debt.length === 0 && collateralUsd < DUST_COLLATERAL_USD) {
    return null;
  }

  const liquidationLtv = usdWeighted(
    collateral.map(({ asset, liquidationLtv: ltv }) => ({
      usd: asset.usd ?? 0,
      ltv,
    })),
    ({ ltv }) => ltv,
  );

  const borrowApr = usdWeighted(
    debt.map(({ asset, apr }) => ({ usd: asset.usd ?? 0, apr })),
    ({ apr }) => apr,
  );

  const hasDebt = debtUsd > 0;
  const health =
    hasDebt && liquidationLtv !== null
      ? (collateralUsd * liquidationLtv) / debtUsd
      : null;

  return {
    id: `${market.id}:${owner.toLowerCase()}`,
    provider: market.provider,
    providerName: market.name,
    network: market.chain,
    chainLabel: market.chainLabel,
    marketId: market.id,
    marketName: market.marketName ?? market.name,
    owner: owner.toLowerCase(),
    manageable: true,
    collateral: collateralAssets,
    debt: debtAssets,
    collateralUsd,
    debtUsd,
    ltv: ltvOf(collateralUsd, debtUsd),
    liquidationLtv: hasDebt ? liquidationLtv : null,
    health,
    liquidationPrice: hasDebt
      ? liquidationPriceOf({
          collateral: collateralAssets,
          debtUsd,
          liquidationLtv,
        })
      : null,
    borrowApr: hasDebt ? borrowApr : null,
    interestPerYearUsd:
      hasDebt && borrowApr !== null ? debtUsd * borrowApr : null,
    status: loanStatus({
      debt: debtAssets,
      collateral: collateralAssets,
      health,
    }),
  };
};
