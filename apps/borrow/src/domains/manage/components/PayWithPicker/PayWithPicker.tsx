import { TokenSelect } from '@aurora-is-near/ui-kit';
import { useId, useRef, useState } from 'react';

import {
  ALL_FILTERS,
  fundingOption,
  markOf,
  passes,
  unique,
} from '@/domains/loan/components/NewLoanForm/tokenOptions';
import { TokenFilters } from '@/domains/loan/components/NewLoanForm/TokenPicker';
import { chainOf } from '@/domains/loan/utils/chains';
import type { FundingAsset } from '@/domains/wallet/types';

/**
 * The wallet token a managed operation pays with (Repay with, Add with): the
 * New loan form's Supply picker (`TokenSelect`, its rows and filters) over
 * the wallet's balances.
 */

/**
 * The picker's tokens: those that can pay, `preferred` (the token the
 * operation needs, on its chain) first, then as the wallet lists them. The
 * first is what a panel starts on.
 */
export const payableTokens = (
  rows: readonly FundingAsset[],
  preferred: string,
): FundingAsset[] => {
  const payable = rows.filter(
    ({ unavailableReason }) => unavailableReason === undefined,
  );

  const own = payable.filter(({ assetId }) => assetId === preferred);
  const rest = payable.filter(({ assetId }) => assetId !== preferred);

  return [...own, ...rest];
};

export function PayWithPicker({
  tokens,
  origin,
  labelId,
  ariaLabel,
  onPick,
}: {
  tokens: readonly FundingAsset[];
  origin: FundingAsset | undefined;
  /** The section label's id, which names the picker with its trigger. */
  labelId: string;
  /** Such as `Choose token to repay with`. */
  ariaLabel: string;
  onPick: (assetId: string) => void;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const triggerId = useId();
  const [filter, setFilter] = useState(ALL_FILTERS);
  const chain = origin ? chainOf(origin.chain) : undefined;
  const chains = unique(tokens.map(({ chain: slug }) => slug));
  // A chain that left the wallet's tokens no longer filters them.
  const active =
    filter.chain === ALL_FILTERS.chain || chains.includes(filter.chain)
      ? filter
      : ALL_FILTERS;

  return (
    <div ref={anchor}>
      <TokenSelect
        anchor={anchor}
        aria-label={ariaLabel}
        aria-labelledby={`${labelId} ${triggerId}`}
        className="w-full"
        filters={
          <TokenFilters
            chains={chains}
            groups={false}
            value={active}
            onChange={setFilter}
          />
        }
        id={triggerId}
        options={tokens
          .filter((token) => passes(active, token.symbol, [token.chain]))
          .map(fundingOption)}
        selected={{
          symbol: origin?.symbol ?? '',
          mark: markOf(origin?.symbol ?? ''),
          chainName: chain?.name ?? '',
          chainColor: chain?.color,
        }}
        value={origin?.assetId}
        onValueChange={onPick}
      />
    </div>
  );
}

/** A `.kv` row (Web-Position.dc.html line 456): 11px 0, a 1px `bd` top rule, 15px. */
export function KvRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-0 border-t border-solid border-bd py-2.75 text-15 leading-font">
      <dt className="text-mut">{label}</dt>
      <dd className="m-0 text-right font-bold">{value}</dd>
    </div>
  );
}
