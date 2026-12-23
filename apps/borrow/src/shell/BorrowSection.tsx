import { LoanFormInputsProvider } from '@/domains/loan/providers/LoanFormInputsProvider';

import { BorrowTabs } from './BorrowTabs';
import { Hero } from './Hero';

/**
 * The Borrow section's layout route: the hero and the Borrow tabs. It holds
 * the New loan form's inputs, so they stay while the user goes to My
 * positions and back.
 */
export function BorrowSection() {
  return (
    <LoanFormInputsProvider>
      <Hero />
      <BorrowTabs />
    </LoanFormInputsProvider>
  );
}
