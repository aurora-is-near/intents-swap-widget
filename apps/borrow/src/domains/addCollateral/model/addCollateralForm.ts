import type { RouteEstimate } from '@/domains/manage/hooks/useRouteEstimate';
import type { FundingAsset } from '@/domains/wallet/types';
import type { LoanPosition } from '@/domains/positions/types';

/**
 * The Add collateral tab's numbers, from the loan as My positions read it:
 * what the loan looks like with `addedUsd` more collateral. Display only;
 * the dialog's figures come from the dry run (`quoteAddCollateral`).
 */

/**
 * The LTV and health with `addedUsd` more collateral; `null` with no debt, or
 * when what is added has no price.
 */
export const projectedRiskAfterAdd = (
  position: Pick<LoanPosition, 'debtUsd' | 'collateralUsd' | 'liquidationLtv'>,
  addedUsd: number | undefined,
): { ltv: number | null; health: number | null } => {
  if (addedUsd === undefined) {
    return { ltv: null, health: null };
  }

  const collateralUsd = position.collateralUsd + Math.max(0, addedUsd);

  if (position.debtUsd <= 0 || collateralUsd <= 0) {
    return { ltv: null, health: null };
  }

  const ltv = position.debtUsd / collateralUsd;
  const health =
    position.liquidationLtv === null ? null : position.liquidationLtv / ltv;

  return { ltv, health };
};

/**
 * One whole collateral token in dollars, as the loan's read prices it;
 * `undefined` when it has no price.
 */
export const collateralPriceUsd = (
  position: Pick<LoanPosition, 'collateral'>,
): number | undefined => {
  const [asset] = position.collateral;

  return asset && asset.usd !== null && asset.amount > 0
    ? asset.usd / asset.amount
    : undefined;
};

/** `atomic` of the loan's collateral in dollars, when it is priced. */
export const collateralUsdOf = (
  position: Pick<LoanPosition, 'collateral'>,
  atomic: bigint,
  decimals: number,
): number | undefined => {
  const price = collateralPriceUsd(position);

  return price === undefined
    ? undefined
    : (Number(atomic) / 10 ** decimals) * price;
};

/** The Add collateral button, by state. */
export type AddCollateralCta =
  | { kind: 'connect' }
  | { kind: 'capReached' }
  | { kind: 'noToken' }
  | { kind: 'enterAmount' }
  | { kind: 'insufficient'; symbol: string }
  | { kind: 'noRoute'; symbol: string }
  | { kind: 'loading' }
  | { kind: 'add' };

export const addCollateralCta = ({
  connected,
  capReached,
  origin,
  amount,
  estimate,
}: {
  connected: boolean;
  /** The collateral's supply cap is reached: nothing more can be supplied. */
  capReached: boolean;
  origin: Pick<FundingAsset, 'symbol' | 'amount'> | undefined;
  /** In the origin token's atomic units. */
  amount: bigint;
  estimate: RouteEstimate;
}): AddCollateralCta => {
  if (!connected) {
    return { kind: 'connect' };
  }

  if (capReached) {
    return { kind: 'capReached' };
  }

  if (!origin) {
    return { kind: 'noToken' };
  }

  if (amount <= 0n) {
    return { kind: 'enterAmount' };
  }

  if (amount > origin.amount) {
    return { kind: 'insufficient', symbol: origin.symbol };
  }

  if (estimate.status === 'none') {
    return { kind: 'noRoute', symbol: origin.symbol };
  }

  return estimate.status === 'pending' ? { kind: 'loading' } : { kind: 'add' };
};
