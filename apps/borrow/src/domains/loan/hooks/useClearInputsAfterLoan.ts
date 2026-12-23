import { IN_FLIGHT_STATUSES } from '@aurora-is-near/intents-connect';
import { useIntentsConnect } from '@aurora-is-near/intents-connect/react';
import { useEffect, useRef } from 'react';

import { useLoanFormInputs } from '../providers/LoanFormInputsProvider';

/**
 * Clears the New loan form's amounts once the loan its inputs asked for has
 * opened (`LoanFormInputsStore.clearAmounts`, which ignores any other loan):
 *
 * - seen here, as the borrow flow's `done` (`doneExecutionId`);
 * - or settled while the New loan tab was not mounted (the user went to My
 *   positions while it was tracked): on mount, that execution's status is
 *   read once. A success clears; a failure or cancel forgets the loan; one
 *   still on its way is left to the flow, which `useRestoreBorrow` hands it
 *   to, and to its `done`.
 */
export const useClearInputsAfterLoan = ({
  address,
  doneExecutionId,
}: {
  address: string | undefined;
  doneExecutionId: string | undefined;
}) => {
  const { clearAmounts, forgetLoan, signedLoanId } = useLoanFormInputs();
  const { api } = useIntentsConnect();
  const apiRef = useRef(api);

  apiRef.current = api;

  useEffect(() => {
    if (doneExecutionId) {
      clearAmounts(doneExecutionId);
    }
  }, [doneExecutionId, clearAmounts]);

  useEffect(() => {
    const executionId = signedLoanId();

    if (address === undefined || executionId === undefined) {
      return;
    }

    apiRef.current
      .listExecutions(address, { id: executionId })
      .then(([execution]) => {
        if (!execution || IN_FLIGHT_STATUSES.includes(execution.status)) {
          return;
        }

        if (execution.status === 'SUCCESS') {
          clearAmounts(executionId);
        } else {
          forgetLoan(executionId);
        }
      })
      // Unread: the amounts stay, as they would without this check.
      .catch(() => {});
  }, [address, clearAmounts, forgetLoan, signedLoanId]);
};
