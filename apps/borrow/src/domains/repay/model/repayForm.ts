import type { RouteEstimate } from '@/domains/manage/hooks/useRouteEstimate';
import type { FundingAsset } from '@/domains/wallet/types';
import type { LoanPosition } from '@/domains/positions/types';

/**
 * The Repay tab's numbers (Web-Position.dc.html lines 1382–1425), from the
 * loan as My positions read it: what the loan looks like after repaying
 * `pct` of its debt. Display only; the repay itself sizes from an on-chain
 * read (`quoteRepay`).
 */

/** The LTV and health after repaying `pct`; both `null` once nothing is owed. */
export const projectedRisk = (
  position: Pick<LoanPosition, 'debtUsd' | 'collateralUsd' | 'liquidationLtv'>,
  pct: number,
): { ltv: number | null; health: number | null } => {
  if (pct >= 100) {
    return { ltv: null, health: null };
  }

  const debtLeft = position.debtUsd * (1 - pct / 100);
  const ltv =
    position.collateralUsd > 0 ? debtLeft / position.collateralUsd : null;

  const health =
    ltv !== null && ltv > 0 && position.liquidationLtv !== null
      ? position.liquidationLtv / ltv
      : null;

  return { ltv, health };
};

/**
 * `atomic` of the loan's debt in dollars, at the price the loan's read gives
 * one token; `undefined` when it has none.
 */
export const debtUsdOf = (
  position: Pick<LoanPosition, 'debt'>,
  atomic: bigint,
  decimals: number,
): number | undefined => {
  const [asset] = position.debt;

  return asset && asset.usd !== null && asset.amount > 0
    ? (Number(atomic) / 10 ** decimals) * (asset.usd / asset.amount)
    : undefined;
};

/** The share of the debt in dollars, as the panel shows "≈ $…". */
export const repayUsd = (
  position: Pick<LoanPosition, 'debtUsd'>,
  pct: number,
) => (position.debtUsd * Math.min(100, Math.max(0, pct))) / 100;

/** The Repay button, as line 1425 words it, by state. */
export type RepayCta =
  | { kind: 'connect' }
  | { kind: 'selectAmount' }
  | { kind: 'loading' }
  | { kind: 'noToken' }
  | { kind: 'insufficient'; symbol: string }
  | { kind: 'noRoute'; symbol: string }
  | { kind: 'repay'; full: boolean };

export const repayCta = ({
  connected,
  pct,
  origin,
  estimate,
}: {
  connected: boolean;
  pct: number;
  origin: Pick<FundingAsset, 'symbol' | 'amount'> | undefined;
  /** What paying costs, in the origin token's atomic units, when quoted. */
  estimate: RouteEstimate;
}): RepayCta => {
  if (!connected) {
    return { kind: 'connect' };
  }

  if (pct <= 0) {
    return { kind: 'selectAmount' };
  }

  if (!origin) {
    return { kind: 'noToken' };
  }

  if (estimate.status === 'none') {
    return { kind: 'noRoute', symbol: origin.symbol };
  }

  if (estimate.status === 'ok' && estimate.amount > origin.amount) {
    return { kind: 'insufficient', symbol: origin.symbol };
  }

  return estimate.status === 'pending'
    ? { kind: 'loading' }
    : { kind: 'repay', full: pct >= 100 };
};
