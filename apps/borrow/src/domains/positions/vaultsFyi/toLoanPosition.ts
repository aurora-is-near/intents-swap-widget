import { formatUnits } from 'viem';

import { byUsdDescending, pricedTotal, sumUsd } from '../model/reserves';
import { loanStatus } from '../model/status';
import { chainLabelOf, isBorrowMarket } from './networks';
import type { LoanPosition, PositionAsset } from '../types';
import type { VaultsFyiPosition, VaultsFyiPositionAsset } from './guards';

/**
 * Collateral without debt worth less than this, in dollars, is dust, not a
 * loan: what accrues while a withdraw of the exact balance is signed (a few
 * wei of interest) stays supplied, and is worth less than any withdraw of
 * it would cost.
 */
export const DUST_COLLATERAL_USD = 0.01;

/** `<network>:<marketId>:<owner>`, built the same from either position read. */
const loanId = (network: string, marketId: string, owner: string) =>
  `${network}:${marketId.toLowerCase()}:${owner.toLowerCase()}`;

/**
 * Debt over collateral, 0 with no debt; `null` when a reserve has no price or
 * there is no collateral. Not vaults.fyi's own `ltv`: that is the most the
 * account may borrow, Aave's `getUserAccountData` `ltv` (0.81 for a loan at
 * 0.51, read 2026-12-02).
 */
const ltvOf = (
  collateral: readonly PositionAsset[],
  debt: readonly PositionAsset[],
): number | null => {
  if (debt.length === 0) {
    return 0;
  }

  const collateralUsd = pricedTotal(collateral, sumUsd(collateral));
  const debtUsd = pricedTotal(debt, sumUsd(debt));

  return collateralUsd !== null && debtUsd !== null && collateralUsd > 0
    ? debtUsd / collateralUsd
    : null;
};

const toAsset = (
  { positionId, asset }: VaultsFyiPositionAsset,
  native: bigint,
  usd: number | null,
): PositionAsset => ({
  id: positionId,
  address: asset.address,
  symbol: asset.symbol,
  amount: Number(formatUnits(native, asset.decimals)),
  decimals: asset.decimals,
  atomic: native,
  usd,
});

/**
 * A vaults.fyi market position as a loan, or `null` when it holds nothing
 * (or only dust: no debt, and priced collateral under `DUST_COLLATERAL_USD`).
 * Collateral is what is supplied with collateral enabled; debt is what is
 * borrowed. Each market keeps all its reserves; a balance vaults.fyi lists in
 * several markets is counted once in the totals, by its `positionId`.
 *
 * The liquidation LTV, borrow APR and the figures built on them are not in a
 * position read; they are `null` here and filled from the market
 * (`withMarketRisk`).
 */
export const toLoanPosition = (
  position: VaultsFyiPosition,
): LoanPosition | null => {
  const { assets } = position;

  const collateral = byUsdDescending(
    assets
      .filter(
        ({ collateralEnabled, suppliedNative }) =>
          collateralEnabled && suppliedNative > 0n,
      )
      .map((asset) => toAsset(asset, asset.suppliedNative, asset.suppliedUsd)),
  );

  const debt = byUsdDescending(
    assets
      .filter(({ borrowedNative }) => borrowedNative > 0n)
      .map((asset) => toAsset(asset, asset.borrowedNative, asset.borrowedUsd)),
  );

  if (collateral.length === 0 && debt.length === 0) {
    return null;
  }

  const collateralUsd = sumUsd(collateral);
  const debtUsd = sumUsd(debt);

  // Unpriced collateral may be worth anything, so it is never dust.
  if (
    debt.length === 0 &&
    collateral.every(({ usd }) => usd !== null) &&
    collateralUsd < DUST_COLLATERAL_USD
  ) {
    return null;
  }

  const health = debt.length > 0 ? position.healthFactor : null;
  const { protocol, network, marketId, userAddress } = position;
  // vaults.fyi names Aave's markets its own way ("Aave V3 BASE Market",
  // "Arbitrum Aave Market"); Borrow's own are "Aave V3" beside the chain,
  // as the market list and Web-Position.dc.html show them.
  const manageable = isBorrowMarket(position);

  return {
    id: loanId(network.name, marketId, userAddress),
    provider: protocol.protocolId,
    providerName: protocol.displayName ?? protocol.name,
    network: network.name,
    chainLabel: chainLabelOf(network.name),
    marketId,
    marketName: manageable
      ? `${protocol.displayName ?? protocol.name} ${protocol.version?.toUpperCase() ?? ''}`.trim()
      : position.name,
    owner: userAddress,
    manageable,
    collateral,
    debt,
    collateralUsd,
    debtUsd,
    ltv: ltvOf(collateral, debt),
    liquidationLtv: null,
    health,
    liquidationPrice: null,
    borrowApr: null,
    interestPerYearUsd: null,
    status: loanStatus({ debt, collateral, health }),
  };
};
