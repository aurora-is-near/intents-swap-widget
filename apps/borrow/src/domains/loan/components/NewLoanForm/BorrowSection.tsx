import { TokenSelect } from '@aurora-is-near/ui-kit';
import { useId, useRef } from 'react';

import { BORROW_FEE_BPS } from '@/config';
import { formatApr } from '@/domains/markets/utils/format';

import { chainOf } from '../../utils/chains';
import { formatAmount, toDisplayNumber } from '../../utils/loanFormat';
import { RouteBanner } from './RouteBanner';
import { markOf, reserveOption } from './tokenOptions';
import { triggerLabel } from './TokenPicker';
import type { LoanForm } from '../../model/loanForm';

/** The fee to two decimals (line 1573), more below one unit. */
const formatFee = (value: number) =>
  value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: value === 0 || value >= 1 ? 2 : 6,
  });

/**
 * Step 2's inputs (the Borrow card, lines 256–293), the route banner under
 * them (`RouteBanner`), and the fee row (line 295). `labelId` is the step's
 * heading, which names the picker. The fee is
 * taken from the bridged collateral, as the dry run reports it, so the row
 * shows it in the collateral and "You receive" is the whole borrow amount
 * (decided in the Borrow execution plan review).
 *
 * The picker lists the borrowable assets with no group or chain chips and
 * no chains on the rows: the loan's chain is chosen for the asset (the
 * lowest rate among the markets the collateral can reach), never picked
 * here. The trigger names that chain only once it is chosen.
 */
export function BorrowSection({
  form,
  labelId,
}: {
  form: LoanForm;
  labelId: string;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const triggerId = useId();
  const receiveId = useId();
  const { borrow, collateral, figures } = form;
  const options = form.borrowAssets.map((asset) =>
    reserveOption(asset, { chains: false }),
  );

  // The chosen market's chain, once the routes answer (`form.market` is set
  // only then); none while they are checked.
  const triggerChain = form.market ? chainOf(form.market.chain) : undefined;

  const received = figures
    ? toDisplayNumber(figures.borrowAmount, borrow.decimals)
    : 0;

  const fee = figures ? toDisplayNumber(figures.fee, collateral.decimals) : 0;

  return (
    <>
      <div ref={anchor} className="flex items-stretch gap-2">
        <TokenSelect
          anchor={anchor}
          aria-label="Choose token to borrow"
          aria-labelledby={triggerLabel(labelId, triggerId)}
          className="w-47 shrink-0"
          emptyLabel="Nothing to borrow against this collateral right now"
          id={triggerId}
          options={options}
          selected={{
            symbol: borrow.symbol,
            mark: markOf(borrow.symbol),
            chainName: triggerChain?.name ?? '',
            chainColor: triggerChain?.color,
          }}
          value={borrow.symbol}
          onValueChange={form.setBorrowSymbol}
        />
        {/* Read-only (decided): the amount and LTV drive it. Line 264:
            1.5px `bd`, radius 14, padding 8px 16px, `sf`; the amount
            30px / 800 / -0.02em / 1.15 on one line, the caption 12px `mut2`. */}
        <div className="box-border flex min-w-0 flex-1 flex-col justify-center rounded-14 border-1.5 border-solid border-bd bg-sf px-4 py-2">
          <output
            aria-labelledby={receiveId}
            className="block truncate text-30 font-extrabold leading-1.15 tracking-title">
            {formatAmount(received)}
          </output>
          <span className="text-12 text-mut2" id={receiveId}>
            You receive · after fee
          </span>
        </div>
      </div>
      <RouteBanner form={form} />
      {/* The fee row (line 295): BORROW_FEE_BPS of the collateral, an
          estimate. The real fee is the API key's Intents Connect fee, which
          the confirm dialog shows as the dry run reports it. */}
      <div className="mt-3 flex justify-between text-14 text-mut">
        <span>Borrow fee · {formatApr(BORROW_FEE_BPS / 10_000)}</span>
        <span className="font-semibold">
          −{formatFee(fee)} {collateral.symbol}
        </span>
      </div>
    </>
  );
}
