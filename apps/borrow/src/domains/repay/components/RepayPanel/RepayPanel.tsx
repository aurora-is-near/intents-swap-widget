import { Button, Chip, Slider } from '@aurora-is-near/ui-kit';
import { useId, useState } from 'react';

import {
  payableTokens,
  PayWithPicker,
  KvRow as Row,
} from '@/domains/manage/components/PayWithPicker/PayWithPicker';
import { useRouteEstimate } from '@/domains/manage/hooks/useRouteEstimate';
import { shownSymbol } from '@/domains/positions/model/reserves';
import { formatAtomic, formatUsd } from '@/domains/loan/utils/loanFormat';
import {
  formatHealth,
  formatLtv,
} from '@/domains/positions/utils/positionFormat';
import type { BorrowReserve } from '@/domains/markets/types';
import type { LoanPosition, PositionAsset } from '@/domains/positions/types';
import type { FundingAsset } from '@/domains/wallet/types';

import { projectedRisk, repayCta, repayUsd } from '../../model/repayForm';
import type { RepayCta } from '../../model/repayForm';

/*
 * The Repay tab (Web-Position.dc.html lines 443–462, script lines
 * 1382–1430): "Repay with", the share of the debt (slider and 25 / 50 / 75
 * / Full), what it costs, the LTV and health after it, and the button.
 * "Repay with" is the New loan form's Supply picker (`TokenSelect`, its rows
 * and filters) over the wallet's balances, in place of the artboard's
 * chips, the debt token on the loan's chain first.
 */

const PCT_CHIPS = [25, 50, 75, 100] as const;

/** The debt's share, atomic, from the loan as read (display only). */
const shareOf = (asset: PositionAsset | undefined, pct: number) =>
  asset ? (asset.atomic * BigInt(Math.round(pct * 100))) / 10_000n : 0n;

const ctaLabel = (
  cta: RepayCta,
  pay: string | undefined,
  symbol: string | undefined,
) => {
  switch (cta.kind) {
    case 'connect':
      return 'Connect wallet';
    case 'selectAmount':
      return 'Select an amount';
    case 'loading':
      return 'Getting a price…';
    case 'noToken':
      return 'No token to repay with';
    case 'insufficient':
      return `Insufficient ${cta.symbol}`;
    case 'noRoute':
      return `Can’t convert ${cta.symbol} right now`;
    default: {
      const amount =
        pay === undefined ? '' : ` ${pay} ${symbol ?? ''}`.trimEnd();

      return cta.full ? `Repay in full ·${amount || ' all'}` : `Repay${amount}`;
    }
  }
};

export type RepayPanelProps = {
  position: LoanPosition;
  /** The loan's debt reserve, as its market lists it. */
  borrow: BorrowReserve;
  connected: boolean;
  /** The connected wallet, to price the repay. */
  address: string | undefined;
  /** The wallet's balances (`useFundingAssets().rows`). */
  rows: readonly FundingAsset[];
  /** The repay is being read and priced before its dialog opens. */
  busy: boolean;
  onConnect: () => void;
  onRepay: (origin: FundingAsset, pct: number) => void;
  /** The slider's id, so "Repay part" can move focus to it. */
  sliderId?: string;
};

/**
 * Keyed by the loan by its parent, so picking another loan starts again at
 * 100% with its own token.
 */
export function RepayPanel({
  position,
  borrow,
  connected,
  address,
  rows,
  busy,
  onConnect,
  onRepay,
  sliderId,
}: RepayPanelProps) {
  const labelId = useId();
  const [pct, setPct] = useState(100);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const tokens = payableTokens(rows, borrow.assetId);
  const origin = tokens.find(({ assetId }) => assetId === picked) ?? tokens[0];

  const [debtAsset] = position.debt;
  const estimate = useRouteEstimate({
    swapType: 'EXACT_OUTPUT',
    origin,
    destination: borrow,
    amount: shareOf(debtAsset, pct),
    refundTo: address,
  });

  const cta = repayCta({ connected, pct, origin, estimate });
  const risk = projectedRisk(position, pct);
  const pay =
    estimate.status === 'ok' && origin
      ? formatAtomic(estimate.amount, origin.decimals)
      : undefined;

  const usd =
    estimate.status === 'ok' && estimate.usd !== undefined
      ? estimate.usd
      : repayUsd(position, pct);

  const conversion = origin !== undefined && origin.assetId !== borrow.assetId;
  // What converting costs over the debt it repays, once priced.
  const conversionPct =
    estimate.status === 'ok' && estimate.usd !== undefined
      ? (estimate.usd / repayUsd(position, pct) - 1) * 100
      : undefined;

  const danger = cta.kind === 'insufficient' || cta.kind === 'noRoute';

  return (
    <div>
      {/* Line 445: 14px / 600 `mut`, 14px above and 8px below. */}
      <div className="mt-3.5 mb-2 text-14 font-semibold text-mut" id={labelId}>
        Repay with
      </div>
      {tokens.length > 0 ? (
        <PayWithPicker
          ariaLabel="Choose token to repay with"
          labelId={labelId}
          origin={origin}
          tokens={tokens}
          onPick={setPicked}
        />
      ) : (
        <p className="m-0 text-14 text-mut2">
          {connected
            ? 'No balance in this wallet can pay this loan back.'
            : 'Connect a wallet to repay from it.'}
        </p>
      )}

      {/* Line 451: the label, and the share in 28px / 800, 20px above. */}
      <div className="mt-5 flex items-baseline justify-between leading-font">
        <div className="text-14 font-semibold text-mut">Amount to repay</div>
        <div className="text-28 font-extrabold tracking-figure">{pct}%</div>
      </div>
      <Slider
        aria-label="Percent of debt to repay"
        className="mt-2.5"
        getAriaValueText={(_formatted, value) => `${value} percent`}
        id={sliderId}
        value={pct}
        onValueChange={setPct}
      />
      {/* Line 453: `.pct` chips, 6px apart, sharing the row. */}
      <div className="mt-2.5 flex gap-1.5">
        {PCT_CHIPS.map((value) => (
          <Chip
            key={value}
            className="flex-1 justify-center rounded-10 px-3.5 py-2 text-14 font-bold"
            pressed={pct === value}
            onClick={() => setPct(value)}>
            {value === 100 ? 'Full' : `${value}%`}
          </Chip>
        ))}
      </div>

      {/* Line 454: "You pay", `sf2`, radius 18, 14px 18px, 16px above. */}
      <div className="mt-4 rounded-18 bg-sf2 px-4.5 py-3.5 leading-font">
        <div className="text-13 text-mut2">You pay</div>
        <div className="text-30 leading-1.15 font-extrabold tracking-figure break-words">
          {pay ?? '—'} {origin?.symbol ?? ''}
        </div>
        <div className="text-13 text-mut2">
          ≈ {formatUsd(usd)}
          {origin
            ? ` · wallet balance ${formatAtomic(origin.amount, origin.decimals)} ${origin.symbol}`
            : ''}
        </div>
      </div>

      <dl className="m-0 mt-2">
        <Row
          label="New LTV"
          value={pct >= 100 ? 'No debt' : formatLtv(risk.ltv)}
        />
        <Row label="New health" value={formatHealth(risk.health)} />
        {conversion ? (
          <Row
            label={`Auto-convert to ${shownSymbol(position.debt, borrow)}`}
            value={
              conversionPct !== undefined && Number.isFinite(conversionPct)
                ? `~${Math.max(0, conversionPct).toFixed(1)}% fee`
                : 'Priced by 1Click'
            }
          />
        ) : null}
      </dl>

      {cta.kind === 'connect' ? (
        <Button className="mt-3 rounded-16" onClick={onConnect}>
          Connect wallet
        </Button>
      ) : (
        <Button
          className="mt-3 rounded-16"
          disabled={cta.kind !== 'repay'}
          loading={busy}
          variant={danger ? 'danger' : 'primary'}
          onClick={() => {
            if (cta.kind === 'repay' && origin) {
              onRepay(origin, pct);
            }
          }}>
          {ctaLabel(cta, pay, origin?.symbol)}
        </Button>
      )}
    </div>
  );
}
