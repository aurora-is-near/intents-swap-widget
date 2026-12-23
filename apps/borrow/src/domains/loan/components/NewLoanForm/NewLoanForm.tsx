import { useId } from 'react';

import { useConnectWallet } from '@/domains/wallet/hooks/useConnectWallet';
import { useWallet } from '@/domains/wallet/hooks/useWallet';

import { useLoanForm } from '../../hooks/useLoanForm';
import { chainOf } from '../../utils/chains';
import { MarketList } from '../MarketList/MarketList';
import { BorrowSection } from './BorrowSection';
import { fieldErrorOf } from './FieldError';
import { LoanCta } from './LoanCta';
import { LoanSummary } from './LoanSummary';
import { LtvField } from './LtvField';
import { RecipientField } from './RecipientField';
import { StepCard } from './StepCard';
import { HeldBalance, SupplySection } from './SupplySection';
import type { BorrowRequest } from '../../hooks/useLoanForm';

/**
 * The New loan tab: the artboard's two columns (lines 213–375) as the
 * "Borrow · 3 steps" artboard's numbered cards. Step 1 holds the
 * collateral; step 2 the borrow, the fee row, the loan-to-value slider and
 * where the loan is received, 18px below. Beside them, step 3 holds the markets
 * for the form's pair: those the LTV is above the max LTV of are off, and
 * the selection is the user's pick while it fits, else BEST (lines
 * 1142–1143). Under it, the summary tiles for the selected market and the
 * call to action.
 *
 * Columns: steps 1–2 `flex:1 1 460px; max-width:560px`, the markets
 * `flex:1.3 1 520px`, gap 24, wrapping to one column on narrow screens.
 *
 * The ready call to action hands the loan to `onBorrow`, which opens the
 * borrow flow (`NewLoanPage`); `borrowing` shows it busy while the flow
 * prepares the dry run. `onSwap` opens the Swap page from the Supply
 * picker's empty state.
 */
export function NewLoanForm({
  onBorrow,
  onSwap,
  borrowing = false,
}: {
  onBorrow?: (request: BorrowRequest) => void;
  onSwap?: () => void;
  borrowing?: boolean;
}) {
  const { isConnected, family, address } = useWallet();
  const connectWallet = useConnectWallet();
  const form = useLoanForm({
    connected: isConnected,
    walletFamily: family,
    address,
  });

  const supplyId = useId();
  const borrowId = useId();
  const marketsId = useId();

  return (
    <div className="flex flex-wrap items-start gap-6">
      {/* Steps 1 and 2 keep the form card's 22px padding at every width
          (inline on the artboard, so the 640px `.card` rule does not reach
          it). */}
      <div className="flex min-w-0 flex-[1_1_460px] flex-col gap-4.5 max-w-140">
        <StepCard
          aside={<HeldBalance funding={form.funding} />}
          className="p-5.5"
          description="What you put up as collateral."
          step={1}
          title="Select your collateral"
          titleId={supplyId}>
          <SupplySection form={form} labelId={supplyId} onSwap={onSwap} />
        </StepCard>
        <StepCard
          className="p-5.5"
          description="The asset, how much of it, and where it lands."
          step={2}
          title="Choose what to borrow"
          titleId={borrowId}>
          <BorrowSection form={form} labelId={borrowId} />
          <LtvField
            error={fieldErrorOf(form.fieldError, 'ltvTooHigh')}
            liquidationLtvBps={form.liquidationLtvBps}
            ltv={form.ltv}
            onLtvChange={form.setLtv}
          />
          {/* The selected market's chain, where the loan lands: not
              `figuresMarket`, which stands in for one when no market fits
              the LTV. */}
          <RecipientField
            chain={
              form.market && {
                name: form.market.chainLabel,
                color: chainOf(form.market.chain).color,
              }
            }
            enabled={form.recipientEnabled}
            lockedReason={
              form.recipientRequired
                ? `Required: your wallet can't receive on ${form.market?.chainLabel ?? 'EVM chains'}`
                : undefined
            }
            value={form.recipient}
            onEnabledChange={form.setRecipientEnabled}
            onValueChange={form.setRecipient}
          />
        </StepCard>
      </div>

      <section aria-label="Markets" className="min-w-0 flex-[1.3_1_520px]">
        {/* Step 3: the live markets as `.mkc` cards (lines 344–363), one
            per provider, for the form's pair and loan size. The card's
            padding is 16px at ≤640px, which leaves the three cards room. */}
        <StepCard
          description="Rates compared across every chain, not just the one you hold. The best one is often elsewhere: we pre-select it and handle the cross-chain part in the same flow."
          step={3}
          title="Select the best protocol"
          titleId={marketsId}>
          <MarketList
            disabledIds={form.disabledMarketIds}
            excludedMarketIds={form.route.unreachableMarketIds}
            pendingMarketIds={form.route.pendingMarketIds}
            loanUsd={form.loanUsd}
            pair={form.pair}
            selectedId={form.market?.provider}
            onSelect={form.pickMarket}
          />
        </StepCard>
        {/* At an LTV no market fits, the figures stand in with the first
            market, as the artboard's `|| M[0]` (line 1143). */}
        <LoanSummary
          healthHundredths={form.figures?.healthHundredths}
          liquidationLtvBps={form.liquidationLtvBps}
          liquidationPriceUsd={form.liquidationPriceUsd}
          ltv={form.ltv}
          maxLtvBps={form.maxLtvBps}
        />
        <LoanCta
          marketName={form.figuresMarket?.name}
          busy={borrowing}
          state={form.cta}
          onBorrow={() => {
            if (form.borrowRequest) {
              onBorrow?.(form.borrowRequest);
            }
          }}
          onConnect={connectWallet}
        />
      </section>
    </div>
  );
}
