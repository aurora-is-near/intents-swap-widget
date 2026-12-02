import {
  DialogDescription,
  DialogTitle,
  StepProgress,
} from '@aurora-is-near/ui-kit';
import type { ReactNode } from 'react';

import { StepBanner } from './StepBanner';
import { SummaryRows } from './SummaryRows';
import { getProgressSteps } from './utils/getProgressSteps';
import { getExtraRows } from './utils/getSummary';
import type { ProgressStep } from './utils/getBorrowDialogStep';
import type { Summary } from './utils/getSummary';

/** Confirm, pending, cancelling and error: the rows and the steps. */
export function ProgressContent({
  step,
  summary,
  earlierPending,
  footer,
}: {
  step: ProgressStep;
  summary: Summary;
  earlierPending: boolean;
  footer: ReactNode;
}) {
  return (
    <>
      {/* The borrow modal's copy (lines 1451–1454). */}
      <DialogTitle>Confirm loan</DialogTitle>
      <DialogDescription>
        Review the terms, then sign once in your wallet.
      </DialogDescription>
      <StepBanner
        earlierPending={earlierPending}
        errorContext={summary.errorContext}
        step={step}
      />
      {summary.rows ? (
        <SummaryRows rows={[...summary.rows, ...getExtraRows(step)]} />
      ) : null}
      {/* Line 1001: 16px above. */}
      <StepProgress
        aria-label="Loan progress"
        className="mt-4"
        steps={getProgressSteps(summary.borrowSymbol, step)}
      />
      {footer}
    </>
  );
}
