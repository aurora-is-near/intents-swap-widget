import { Banner, Button, Card, cn } from '@aurora-is-near/ui-kit';
import { useId } from 'react';

import { pricedTotal } from '../../model/reserves';
import {
  formatHealth,
  formatLiquidationLtv,
  formatLiquidationPrice,
  formatLtv,
  formatOptionalApr,
  formatUsdCents,
  healthTone,
  pairLabel,
  pillLabel,
  reservesLabel,
  riskText,
} from '../../utils/positionFormat';
import { LtvMeter } from '../LtvMeter/LtvMeter';
import type { LoanPosition, PositionAsset } from '../../types';

/*
 * Web-Position.dc.html lines 401–434 (`posActive`), for every loan. The
 * Mob-* artboards share the markup: below 640px only the card's padding
 * changes (16px, from `Card`), and the tile grids reflow by their `auto-fit`
 * columns.
 */

/** The loan's name for assistive technology: "WETH → USDC, Aave V3 Base on Base". */
const loanName = (position: LoanPosition) => {
  const pair = pairLabel(position);
  const market = `${position.marketName} on ${position.chainLabel}`;

  return pair ? `${pair}, ${market}` : market;
};

/**
 * A Collateral or Debt tile (lines 416–417): the largest reserve in 30px /
 * 800 / -0.03em at line-height 1.15, with "+N more"; the dollar total and the
 * chain under it.
 */
function ReservesTile({
  label,
  assets,
  usd,
  chain,
}: {
  label: string;
  assets: readonly PositionAsset[];
  usd: number;
  chain: string;
}) {
  const { amount, more } = reservesLabel(assets);
  const total = pricedTotal(assets, usd);

  return (
    <div className="min-w-0 rounded-18 bg-sf2 px-4.5 py-4 leading-font">
      <dt className="text-13 text-mut2">{label}</dt>
      <dd className="m-0">
        <span className="block text-30 leading-1.15 font-extrabold tracking-figure break-words">
          {amount}
          {more ? (
            <span className="ml-2 text-13 font-semibold tracking-normal text-mut2">
              {more}
            </span>
          ) : null}
        </span>
        <span className="block text-13 text-mut2">
          {/* No total when a reserve has no price: the sum would leave it out. */}
          {total === null ? '—' : `≈ ${formatUsdCents(total)}`} · {chain}
        </span>
      </dd>
    </div>
  );
}

/**
 * A stat tile (lines 427–431): `sf2`, radius 14, padding 12px 16px; the label
 * 12px `mut2`, the value 26px / 800 / -0.02em.
 */
function StatTile({
  label,
  value,
  tone = 'text-ink',
}: {
  label: string;
  value: string;
  /** The value's colour class. */
  tone?: string;
}) {
  return (
    <div className="min-w-0 rounded-14 bg-sf2 px-4 py-3 leading-font">
      <dt className="text-12 text-mut2">{label}</dt>
      <dd
        className={cn(
          'm-0 text-26 font-extrabold tracking-title break-words',
          tone,
        )}>
        {value}
      </dd>
    </div>
  );
}

/**
 * The `market · APR` pill (line 406): `tint`, 1.5px `limebd` border, radius
 * 999, padding 5px 12px, 13px / 700, with the 7px live dot.
 */
function MarketPill({ position }: { position: LoanPosition }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border-1.5 border-solid border-limebd bg-tint px-3 py-1.25 text-13 leading-font font-bold">
      <span
        aria-hidden="true"
        className="inline-block size-1.75 rounded-full bg-live"
      />
      {pillLabel(position)}
    </span>
  );
}

/**
 * "Close to liquidation" (lines 408–414): the kit's tinted danger banner,
 * announced at once (`role="alert"`), 16px under the header. Repay part
 * (`.seg`) moves to the Repay tab when the loan can be repaid here; Add
 * collateral (`.seg.sel`) moves to the Add collateral tab when the market
 * can supply here, and is drawn disabled (`.seg:disabled`, opacity .45)
 * otherwise. Both are left out for a read-only loan.
 */
function RiskBanner({
  position,
  onRepayPart,
  onAddCollateral,
}: {
  position: LoanPosition;
  onRepayPart?: () => void;
  onAddCollateral?: () => void;
}) {
  return (
    <Banner className="mt-4" title="Close to liquidation" tinted tone="danger">
      {riskText(position)}
      {position.manageable ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            className="border-ink bg-ink text-sf disabled:opacity-45"
            disabled={!onAddCollateral}
            variant="secondary"
            onClick={onAddCollateral}>
            Add collateral
          </Button>
          <Button
            className="disabled:opacity-45"
            disabled={!onRepayPart}
            variant="secondary"
            onClick={onRepayPart}>
            Repay part
          </Button>
        </div>
      ) : null}
    </Banner>
  );
}

type PositionCardProps = {
  position: LoanPosition;
  /** "Repay part" on the risk banner; disabled when not given. */
  onRepayPart?: () => void;
  /** "Add collateral" on the risk banner; disabled when not given. */
  onAddCollateral?: () => void;
};

/**
 * One loan on My positions (`posActive`, lines 403–434), with the "Close to
 * liquidation" banner when it is at risk. A repaid loan shows the same card
 * with no debt. A loan Borrow cannot manage (`manageable: false`) has the
 * provider's name in the pill and no action buttons.
 *
 * Left out until its data exists: "Borrow fee paid" (line 432, no source).
 * The Repay / Add collateral panel beside it (lines 436–485) is the page's.
 */
export function PositionCard({
  position,
  onRepayPart,
  onAddCollateral,
}: PositionCardProps) {
  const ltvLabelId = useId();
  const { health, ltv, liquidationLtv } = position;

  return (
    <Card
      aria-label={loanName(position)}
      className="min-w-0 flex-[1.2_1_480px]"
      role="region">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="font-sans text-12 tracking-label text-mut2">
          {/* Line 405. With no debt left it may be a repaid loan or a plain
              supply that never borrowed: the reserves cannot tell. */}
          {position.status === 'repaid' ? 'COLLATERAL ONLY' : 'ACTIVE LOAN'}
        </div>
        <MarketPill position={position} />
      </div>
      {position.status === 'at-risk' ? (
        <RiskBanner
          position={position}
          onAddCollateral={onAddCollateral}
          onRepayPart={onRepayPart}
        />
      ) : null}
      <dl className="m-0 mt-4 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        <ReservesTile
          assets={position.collateral}
          chain={position.chainLabel}
          label="Collateral"
          usd={position.collateralUsd}
        />
        <ReservesTile
          assets={position.debt}
          chain={position.chainLabel}
          label="Debt"
          usd={position.debtUsd}
        />
      </dl>
      <div className="mt-5.5 flex items-baseline justify-between leading-font">
        <div className="text-14 font-semibold text-mut" id={ltvLabelId}>
          Loan to value
        </div>
        <div
          aria-hidden="true"
          className="text-28 font-extrabold tracking-figure">
          {formatLtv(ltv)}
        </div>
      </div>
      <LtvMeter
        className="mt-5.5"
        labelledBy={ltvLabelId}
        liquidationLtv={liquidationLtv}
        ltv={ltv}
      />
      <dl className="m-0 mt-5 grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2.5">
        <StatTile
          label="Health"
          tone={healthTone(health)}
          value={formatHealth(health)}
        />
        <StatTile
          label="Liquidation LTV"
          value={formatLiquidationLtv(liquidationLtv)}
        />
        <StatTile
          label="Liq. price"
          value={formatLiquidationPrice(position.liquidationPrice)}
        />
        <StatTile
          label="Borrow APR"
          value={formatOptionalApr(position.borrowApr)}
        />
        <StatTile
          label="Interest / year"
          value={formatUsdCents(position.interestPerYearUsd)}
        />
      </dl>
    </Card>
  );
}
