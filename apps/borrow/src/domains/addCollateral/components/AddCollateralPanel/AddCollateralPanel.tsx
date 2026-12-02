import { AmountInput, Button } from '@aurora-is-near/ui-kit';
import { useId, useState } from 'react';

import { toAtomic } from '@/domains/loan/model/funding';
import { formatAtomic, formatUsd } from '@/domains/loan/utils/loanFormat';
import {
  KvRow,
  payableTokens,
  PayWithPicker,
} from '@/domains/manage/components/PayWithPicker/PayWithPicker';
import { useRouteEstimate } from '@/domains/manage/hooks/useRouteEstimate';
import { shownSymbol } from '@/domains/positions/model/reserves';
import {
  formatHealth,
  formatLtv,
} from '@/domains/positions/utils/positionFormat';
import type { CollateralReserve } from '@/domains/markets/types';
import type { LoanPosition } from '@/domains/positions/types';
import type { FundingAsset } from '@/domains/wallet/types';

import {
  addCollateralCta,
  collateralUsdOf,
  projectedRiskAfterAdd,
} from '../../model/addCollateralForm';
import type { AddCollateralCta } from '../../model/addCollateralForm';

/*
 * The Add collateral tab, laid out as the Repay tab beside it: "Add with"
 * (the shared wallet-token picker, the collateral itself on the loan's
 * chain first), how much to spend, the collateral it buys, the LTV and
 * health after it, and the button.
 */

const ctaLabel = (cta: AddCollateralCta, symbol: string) => {
  switch (cta.kind) {
    case 'connect':
      return 'Connect wallet';
    case 'capReached':
      return `${symbol} supply cap reached`;
    case 'noToken':
      return 'No token to add with';
    case 'enterAmount':
      return 'Enter an amount';
    case 'insufficient':
      return `Insufficient ${cta.symbol}`;
    case 'noRoute':
      return `Can’t convert ${cta.symbol} right now`;
    case 'loading':
      return 'Getting a price…';
    default:
      return `Add ${symbol} collateral`;
  }
};

/** `amount` of `origin` in dollars, at its wallet balance's price. */
const originUsd = (origin: FundingAsset | undefined, amount: bigint) =>
  origin?.usdValue !== undefined && origin.amount > 0n
    ? (origin.usdValue * Number(amount)) / Number(origin.amount)
    : undefined;

export type AddCollateralPanelProps = {
  position: LoanPosition;
  /** The loan's collateral reserve, as its market lists it. */
  collateral: CollateralReserve;
  connected: boolean;
  /** The connected wallet, to price the estimate. */
  address: string | undefined;
  /** The wallet's balances (`useFundingAssets().rows`). */
  rows: readonly FundingAsset[];
  /** It is being priced before its dialog opens. */
  busy: boolean;
  onConnect: () => void;
  /** `amount` in the origin token's atomic units. */
  onAdd: (origin: FundingAsset, amount: bigint) => void;
  /** The amount field's id, so the banner's "Add collateral" can focus it. */
  amountId?: string;
};

/**
 * Keyed by the loan by its parent, so picking another loan starts again
 * empty with its own token.
 */
export function AddCollateralPanel({
  position,
  collateral,
  connected,
  address,
  rows,
  busy,
  onConnect,
  onAdd,
  amountId,
}: AddCollateralPanelProps) {
  const labelId = useId();
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const [entry, setEntry] = useState<{ assetId?: string; value: string }>({
    value: '',
  });

  const tokens = payableTokens(rows, collateral.assetId);
  const origin = tokens.find(({ assetId }) => assetId === picked) ?? tokens[0];

  // An amount is of the token it was typed for: a balance refresh may put
  // another one first.
  const typed = entry.assetId === origin?.assetId ? entry.value : '';
  const amount = origin ? toAtomic(typed, origin.decimals) : 0n;
  const symbol = shownSymbol(position.collateral, collateral);
  const estimate = useRouteEstimate({
    swapType: 'EXACT_INPUT',
    origin,
    destination: collateral,
    amount,
    refundTo: address,
  });

  const cta = addCollateralCta({
    connected,
    capReached: collateral.unavailableReason === 'cap-reached',
    origin,
    amount,
    estimate,
  });

  const out = estimate.status === 'ok' ? estimate.amount : undefined;
  const addedUsd =
    out === undefined
      ? undefined
      : (collateralUsdOf(position, out, collateral.decimals) ??
        (estimate.status === 'ok' ? estimate.usd : undefined));

  // Nothing typed adds nothing; "—" is for an amount not priced (yet).
  const unpriced = amount > 0n ? '—' : '0';

  // The loan as it is until there is an amount to add.
  const risk =
    out === undefined ? position : projectedRiskAfterAdd(position, addedUsd);

  const payUsd = originUsd(origin, amount);
  const conversion =
    origin !== undefined && origin.assetId !== collateral.assetId;

  const danger = cta.kind === 'insufficient' || cta.kind === 'noRoute';

  return (
    <div>
      <div className="mt-3.5 mb-2 text-14 font-semibold text-mut" id={labelId}>
        Add with
      </div>
      {tokens.length > 0 ? (
        <PayWithPicker
          ariaLabel="Choose token to add collateral with"
          labelId={labelId}
          origin={origin}
          tokens={tokens}
          onPick={(assetId) => {
            setPicked(assetId);
            setEntry({ assetId, value: '' });
          }}
        />
      ) : (
        <p className="m-0 text-14 text-mut2">
          {connected
            ? 'No balance in this wallet can be added as collateral.'
            : 'Connect a wallet to add collateral from it.'}
        </p>
      )}

      <div className="mt-5 mb-2 text-14 font-semibold text-mut" aria-hidden>
        Amount to add
      </div>
      <AmountInput
        decimals={origin?.decimals}
        hideLabel
        id={amountId}
        label={`Amount of ${origin?.symbol ?? 'token'} to add`}
        secondary={
          <>
            ≈ {payUsd === undefined ? '$—' : formatUsd(payUsd)}
            {origin
              ? ` · wallet balance ${formatAtomic(origin.amount, origin.decimals)} ${origin.symbol}`
              : ''}
          </>
        }
        value={typed}
        onValueChange={(value) => setEntry({ assetId: origin?.assetId, value })}
      />

      <div className="mt-4 rounded-18 bg-sf2 px-4.5 py-3.5 leading-font">
        <div className="text-13 text-mut2">You add</div>
        <div className="text-30 leading-1.15 font-extrabold tracking-figure break-words">
          {out === undefined
            ? unpriced
            : `≈ ${formatAtomic(out, collateral.decimals)}`}{' '}
          {symbol}
        </div>
        <div className="text-13 text-mut2">
          ≈ {addedUsd === undefined ? `$${unpriced}` : formatUsd(addedUsd)} of
          collateral
        </div>
      </div>

      <dl className="m-0 mt-2">
        <KvRow label="New LTV" value={formatLtv(risk.ltv)} />
        <KvRow label="New health" value={formatHealth(risk.health)} />
        {conversion ? (
          <KvRow label={`Auto-convert to ${symbol}`} value="Priced by 1Click" />
        ) : null}
      </dl>

      {cta.kind === 'connect' ? (
        <Button className="mt-3 rounded-16" onClick={onConnect}>
          Connect wallet
        </Button>
      ) : (
        <Button
          className="mt-3 rounded-16"
          disabled={cta.kind !== 'add'}
          loading={busy}
          variant={danger ? 'danger' : 'primary'}
          onClick={() => {
            if (cta.kind === 'add' && origin) {
              onAdd(origin, amount);
            }
          }}>
          {ctaLabel(cta, symbol)}
        </Button>
      )}
    </div>
  );
}
