import { createContext, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { DEFAULT_PAIR } from '../model/reserveAssets';

/** The slider's starting loan-to-value, in whole percent (line 1053). */
export const DEFAULT_LTV = 50;

/**
 * What the user entered on the New loan form. Everything else the form shows
 * (quotes, route checks, figures, validation, balances) is derived from
 * these by the loan model, so it is computed afresh, never kept.
 */
export type LoanFormInputs = {
  /** The held balance picked, connected. */
  fundingId: string | undefined;
  /** The collateral picked, not connected. */
  collateralPick: string | undefined;
  /** The collateral amount, as typed. */
  amount: string;
  borrowSymbol: string;
  /** The loan-to-value, in whole percent. */
  ltv: number;
  /** The market provider picked, if not the best one. */
  pickedProvider: string | undefined;
  /** "Another wallet" is ticked. */
  recipientTicked: boolean;
  /** The recipient wallet address, as typed. */
  recipient: string;
};

export const INITIAL_LOAN_FORM_INPUTS: LoanFormInputs = {
  fundingId: undefined,
  collateralPick: undefined,
  amount: '',
  borrowSymbol: DEFAULT_PAIR.borrow,
  ltv: DEFAULT_LTV,
  pickedProvider: undefined,
  recipientTicked: false,
  recipient: '',
};

export type LoanFormInputsStore = {
  inputs: LoanFormInputs;
  setFundingId: (id: string | undefined) => void;
  setCollateralPick: (symbol: string | undefined) => void;
  setAmount: (amount: string) => void;
  setBorrowSymbol: (symbol: string) => void;
  setLtv: (ltv: number) => void;
  setPickedProvider: (provider: string | undefined) => void;
  setRecipientTicked: (ticked: boolean) => void;
  setRecipient: (recipient: string) => void;
  /**
   * Borrow was pressed: the amount and loan-to-value entered are those of
   * the loan now asked for. Replaces any loan asked for earlier.
   */
  startLoan: () => void;
  /** The loan asked for was created as `executionId`. */
  loanCreated: (executionId: string) => void;
  /** The execution of the loan asked for, once created and until settled. */
  signedLoanId: () => string | undefined;
  /**
   * The loan `executionId` opened: when it is the loan these inputs asked
   * for, and its amount and loan-to-value are still those entered, the
   * amount goes back to empty and the loan-to-value to its default, while
   * the tokens, the market picked and the recipient stay. Another loan
   * (the previous borrow followed instead), or inputs changed since (typed
   * for the next loan while it was tracked), clear nothing. Once per loan.
   */
  clearAmounts: (executionId: string) => void;
  /** The loan `executionId` failed or was cancelled: nothing to clear. */
  forgetLoan: (executionId: string) => void;
};

/** The inputs and their setters, kept in React state only. */
const useLoanFormInputsState = (): LoanFormInputsStore => {
  const [inputs, setInputs] = useState(INITIAL_LOAN_FORM_INPUTS);
  // The inputs as last rendered, for `startLoan`.
  const inputsRef = useRef(inputs);
  // The loan these inputs asked for: what was entered, and its execution.
  const askedRef = useRef<
    { amount: string; ltv: number; executionId?: string } | undefined
  >(undefined);

  inputsRef.current = inputs;

  const actions = useMemo(() => {
    const setter =
      <K extends keyof LoanFormInputs>(key: K) =>
      (value: LoanFormInputs[K]) => {
        setInputs((current) =>
          Object.is(current[key], value)
            ? current
            : { ...current, [key]: value },
        );
      };

    return {
      setFundingId: setter('fundingId'),
      setCollateralPick: setter('collateralPick'),
      setAmount: setter('amount'),
      setBorrowSymbol: setter('borrowSymbol'),
      setLtv: setter('ltv'),
      setPickedProvider: setter('pickedProvider'),
      setRecipientTicked: setter('recipientTicked'),
      setRecipient: setter('recipient'),
      startLoan: () => {
        const { amount, ltv } = inputsRef.current;

        askedRef.current = { amount, ltv };
      },
      loanCreated: (executionId: string) => {
        if (askedRef.current) {
          askedRef.current = { ...askedRef.current, executionId };
        }
      },
      signedLoanId: () => askedRef.current?.executionId,
      clearAmounts: (executionId: string) => {
        const asked = askedRef.current;

        if (asked?.executionId !== executionId) {
          return;
        }

        askedRef.current = undefined;
        setInputs((current) =>
          current.amount === asked.amount && current.ltv === asked.ltv
            ? {
                ...current,
                amount: INITIAL_LOAN_FORM_INPUTS.amount,
                ltv: INITIAL_LOAN_FORM_INPUTS.ltv,
              }
            : current,
        );
      },
      forgetLoan: (executionId: string) => {
        if (askedRef.current?.executionId === executionId) {
          askedRef.current = undefined;
        }
      },
    };
  }, []);

  return useMemo(() => ({ inputs, ...actions }), [inputs, actions]);
};

const LoanFormInputsContext = createContext<LoanFormInputsStore | null>(null);

/**
 * Holds the New loan form's inputs above the Borrow tabs (`BorrowSection`),
 * so going to My positions and back shows what was entered. In memory only:
 * nothing is written to storage or the URL, so a reload, or leaving the
 * Borrow section, starts the form afresh.
 */
export function LoanFormInputsProvider({ children }: { children: ReactNode }) {
  const store = useLoanFormInputsState();

  return (
    <LoanFormInputsContext.Provider value={store}>
      {children}
    </LoanFormInputsContext.Provider>
  );
}

/**
 * The New loan form's inputs. Inside `LoanFormInputsProvider` they are the
 * provider's; outside it (a form rendered on its own, as in its tests) they
 * are the calling component's own, and go with it.
 */
export const useLoanFormInputs = (): LoanFormInputsStore => {
  const shared = useContext(LoanFormInputsContext);
  const own = useLoanFormInputsState();

  return shared ?? own;
};
