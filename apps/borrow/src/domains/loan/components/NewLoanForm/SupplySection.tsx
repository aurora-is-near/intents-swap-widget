import {
  AmountInput,
  Banner,
  Button,
  Skeleton,
  TokenSelect,
} from '@aurora-is-near/ui-kit';
import { useId, useRef, useState } from 'react';
import type { RefObject } from 'react';

import {
  heldSymbolOf,
  isPickable,
  sameSymbol,
} from '../../model/reserveAssets';
import { chainOf } from '../../utils/chains';
import { formatAtomic, formatUsd } from '../../utils/loanFormat';
import { FieldError, fieldErrorOf } from './FieldError';
import { SupplyEmptyState } from './SupplyEmptyState';
import {
  ALL_FILTERS,
  fundingOption,
  markOf,
  passes,
  reserveOption,
  unique,
} from './tokenOptions';
import { TokenFilters, triggerLabel } from './TokenPicker';
import type { LoanForm } from '../../model/loanForm';
import type { FilterValue } from './tokenOptions';

/**
 * The Supply picker's options: the wallet's balances a provider takes as
 * collateral, or, not connected, the collateral.
 */
const supplyOptions = (form: LoanForm, filter: FilterValue) =>
  form.connected
    ? form.supply.rows
        .filter((asset) => passes(filter, asset.symbol, [asset.chain]))
        .map(fundingOption)
    : form.collateralAssets
        .filter((asset) =>
          passes(
            filter,
            asset.symbol,
            asset.markets.map(({ chain }) => chain),
          ),
        )
        .map((asset) => reserveOption(asset));

/** The chains the Supply picker filters by. */
const supplyChains = (form: LoanForm) =>
  form.connected
    ? unique(form.supply.rows.map(({ chain }) => chain))
    : unique(
        form.collateralAssets.flatMap(({ markets }) =>
          markets.map(({ chain }) => chain),
        ),
      );

/**
 * The held balance's chain; not connected, the chosen market's, which is
 * set only once the routes answer (none before).
 */
const triggerChainOf = ({ funding, market }: LoanForm) => {
  const slug = funding.asset?.chain ?? market?.chain;

  return slug ? chainOf(slug) : undefined;
};

/**
 * What a wallet could hold to supply, for the empty state: each collateral
 * a market takes now, as the token held for it (ETH for WETH), once each.
 */
const heldCollateralOf = ({ collateralAssets }: LoanForm) =>
  unique(
    collateralAssets
      .filter(isPickable)
      .map(({ symbol }) => heldSymbolOf(symbol)),
  );

/** The picked balance's asset id; not connected, the collateral's symbol. */
const pickedValue = ({ funding, collateralAssets }: LoanForm) =>
  funding.asset
    ? funding.asset.assetId
    : collateralAssets.find(({ symbol }) => sameSymbol(symbol, funding.symbol))
        ?.symbol;

/** The Supply token picker, or its placeholder while the balances load. */
function SupplyPicker({
  form,
  anchor,
  labelId,
  onSwap,
}: {
  form: LoanForm;
  anchor: RefObject<HTMLDivElement | null>;
  labelId: string;
  onSwap?: () => void;
}) {
  const [filter, setFilter] = useState(ALL_FILTERS);
  const triggerId = useId();
  const { connected, supply, funding } = form;
  const loading =
    connected && supply.status === 'loading' && supply.rows.length === 0;

  if (loading) {
    return (
      // The trigger's place, as tall as the row.
      <div aria-busy="true" className="flex w-47 shrink-0">
        <span className="sr-only">Loading balances</span>
        <Skeleton height="auto" radius={14} width="100%" />
      </div>
    );
  }

  const triggerChain = triggerChainOf(form);
  // Connected, every balance read, and nothing to supply: no chips to
  // filter an empty list. A failed or partial read is not "nothing held".
  const nothingToSupply =
    connected &&
    supply.status === 'ready' &&
    form.fundingAssets.unreadChains.length === 0 &&
    supply.rows.length === 0;

  return (
    <TokenSelect
      anchor={anchor}
      aria-label="Choose collateral token"
      aria-labelledby={triggerLabel(labelId, triggerId)}
      className="w-47 shrink-0"
      emptyLabel={
        nothingToSupply ? (
          <SupplyEmptyState symbols={heldCollateralOf(form)} onSwap={onSwap} />
        ) : undefined
      }
      filters={
        nothingToSupply ? undefined : (
          <TokenFilters
            chains={supplyChains(form)}
            value={filter}
            onChange={setFilter}
          />
        )
      }
      id={triggerId}
      options={supplyOptions(form, filter)}
      selected={{
        symbol: funding.symbol,
        mark: markOf(funding.symbol),
        chainName: triggerChain?.name ?? '',
        chainColor: triggerChain?.color,
      }}
      value={pickedValue(form)}
      onValueChange={form.pickFunding}
    />
  );
}

/**
 * A failed read as a whole (no balances at all), or some chains not read:
 * either way a warning with a retry.
 */
function BalancesWarning({
  fundingAssets,
}: {
  fundingAssets: LoanForm['fundingAssets'];
}) {
  const failed = fundingAssets.status === 'error';

  if (!failed && fundingAssets.unreadChains.length === 0) {
    return null;
  }

  return (
    <Banner
      className="mt-3"
      title={failed ? 'Balances did not load' : 'Some balances did not load'}
      tone="warning">
      <p className="m-0">
        {failed
          ? 'Your wallet’s balances could not be read.'
          : `Balances on ${fundingAssets.unreadChains
              .map((slug) => chainOf(slug).name)
              .join(', ')} could not be read.`}
      </p>
      <Button
        className="mt-2.5 px-3.5 py-1.5 text-14"
        variant="secondary"
        onClick={fundingAssets.refresh}>
        Try again
      </Button>
    </Banner>
  );
}

/**
 * The picked balance, right of step 1's heading: what the wallet holds of
 * the selected asset on its chain. Nothing while not connected or with no
 * balance picked.
 */
export function HeldBalance({ funding }: { funding: LoanForm['funding'] }) {
  const { asset } = funding;

  if (!asset) {
    return null;
  }

  return (
    <span className="text-12 text-mut">
      Available {formatAtomic(asset.amount, asset.decimals)} {asset.symbol}
    </span>
  );
}

/**
 * Step 1's content (the Supply card, lines 216–253): the collateral picker
 * and amount. `labelId` is the step's heading, which names the picker. An
 * amount above the balance is marked invalid, with the error under it.
 */
export function SupplySection({
  form,
  labelId,
  onSwap,
}: {
  form: LoanForm;
  labelId: string;
  /** Opens the Swap page, offered when nothing held can be supplied. */
  onSwap?: () => void;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const errorId = useId();
  const { connected, fundingAssets, funding } = form;
  const error = fieldErrorOf(form.fieldError, 'insufficientBalance');

  return (
    <>
      <div ref={anchor} className="flex items-stretch gap-2">
        <SupplyPicker
          anchor={anchor}
          form={form}
          labelId={labelId}
          onSwap={onSwap}
        />
        <AmountInput
          aria-describedby={error ? errorId : undefined}
          aria-invalid={error ? true : undefined}
          className="min-w-0 flex-1"
          decimals={funding.decimals}
          hideLabel
          label="Collateral amount"
          secondary={
            <>
              ≈{' '}
              {form.amountUsd === undefined ? '$—' : formatUsd(form.amountUsd)}
            </>
          }
          value={form.amount}
          onValueChange={form.setAmount}
        />
      </div>
      <FieldError id={errorId} message={error} />
      {connected ? <BalancesWarning fundingAssets={fundingAssets} /> : null}
    </>
  );
}
