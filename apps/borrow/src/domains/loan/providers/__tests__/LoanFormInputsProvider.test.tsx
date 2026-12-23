import { act, render, renderHook, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';

import {
  DEFAULT_LTV,
  INITIAL_LOAN_FORM_INPUTS,
  LoanFormInputsProvider,
  useLoanFormInputs,
} from '../LoanFormInputsProvider';
import type { LoanFormInputsStore } from '../LoanFormInputsProvider';

const RECIPIENT = '0x7a3f5b2e8d1c4a6f9e0b3d7c2a8f1e4b6d0c9c21';

const wrapper = ({ children }: { children: ReactNode }) => (
  <LoanFormInputsProvider>{children}</LoanFormInputsProvider>
);

/** Fills every input, as a user filling the form would. */
const fill = (store: LoanFormInputsStore) => {
  store.setFundingId('nep141:base.omft.near');
  store.setCollateralPick('ARB');
  store.setAmount('1.25');
  store.setBorrowSymbol('USDT');
  store.setLtv(65);
  store.setPickedProvider('spark');
  store.setRecipientTicked(true);
  store.setRecipient(RECIPIENT);
};

const FILLED = {
  fundingId: 'nep141:base.omft.near',
  collateralPick: 'ARB',
  amount: '1.25',
  borrowSymbol: 'USDT',
  ltv: 65,
  pickedProvider: 'spark',
  recipientTicked: true,
  recipient: RECIPIENT,
};

function Reader({
  onStore,
}: {
  onStore: (store: LoanFormInputsStore) => void;
}) {
  const store = useLoanFormInputs();

  onStore(store);

  return <output aria-label="inputs">{JSON.stringify(store.inputs)}</output>;
}

/**
 * The provider with a reader that mounts and unmounts under it, as the New
 * loan tab does when the user goes to My positions and back.
 */
function Tabs({ onStore }: { onStore: (store: LoanFormInputsStore) => void }) {
  const [shown, setShown] = useState(true);

  return (
    <LoanFormInputsProvider>
      <button type="button" onClick={() => setShown((value) => !value)}>
        Toggle
      </button>
      {shown && <Reader onStore={onStore} />}
    </LoanFormInputsProvider>
  );
}

describe('LoanFormInputsProvider', () => {
  it('starts with an empty amount, the default pair and LTV, and no recipient', () => {
    const { result } = renderHook(() => useLoanFormInputs(), { wrapper });

    expect(result.current.inputs).toEqual({
      fundingId: undefined,
      collateralPick: undefined,
      amount: '',
      borrowSymbol: 'USDC',
      ltv: DEFAULT_LTV,
      pickedProvider: undefined,
      recipientTicked: false,
      recipient: '',
    });
  });

  it('keeps what was entered while the form unmounts and mounts again', () => {
    let store: LoanFormInputsStore | undefined;

    render(
      <Tabs
        onStore={(next) => {
          store = next;
        }}
      />,
    );

    act(() => fill(store!));

    const toggle = screen.getByRole('button', { name: 'Toggle' });

    act(() => toggle.click());

    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    act(() => toggle.click());

    expect(
      JSON.parse(screen.getByRole('status', { name: 'inputs' }).textContent!),
    ).toEqual(FILLED);
  });

  it('without the provider, keeps the inputs only while the form is mounted', () => {
    const first = renderHook(() => useLoanFormInputs());

    act(() => fill(first.result.current));

    expect(first.result.current.inputs).toEqual(FILLED);

    first.unmount();

    const second = renderHook(() => useLoanFormInputs());

    expect(second.result.current.inputs).toEqual(INITIAL_LOAN_FORM_INPUTS);
  });

  /** Fills the form, presses Borrow, and the loan is created as `id`. */
  const askFor = (store: () => LoanFormInputsStore, id: string) => {
    act(() => fill(store()));
    act(() => store().startLoan());
    act(() => store().loanCreated(id));
  };

  it('after the loan asked for opens, clears the amount and the LTV and keeps the tokens, the market and the recipient', () => {
    const { result } = renderHook(() => useLoanFormInputs(), { wrapper });

    askFor(() => result.current, 'exec-1');

    expect(result.current.signedLoanId()).toBe('exec-1');

    act(() => result.current.clearAmounts('exec-1'));

    expect(result.current.inputs).toEqual({
      ...FILLED,
      amount: '',
      ltv: DEFAULT_LTV,
    });
    expect(result.current.signedLoanId()).toBeUndefined();
  });

  it('clears nothing for another loan, or one never created', () => {
    const { result } = renderHook(() => useLoanFormInputs(), { wrapper });

    act(() => fill(result.current));
    act(() => result.current.clearAmounts('exec-other'));

    expect(result.current.inputs).toEqual(FILLED);

    // Borrow pressed, but the previous borrow was followed instead.
    act(() => result.current.startLoan());
    act(() => result.current.clearAmounts('exec-previous'));

    expect(result.current.inputs).toEqual(FILLED);

    act(() => result.current.loanCreated('exec-1'));
    act(() => result.current.clearAmounts('exec-other'));

    expect(result.current.inputs).toEqual(FILLED);
  });

  it('clears nothing when the amount or LTV changed since Borrow, and only once per loan', () => {
    const { result } = renderHook(() => useLoanFormInputs(), { wrapper });

    askFor(() => result.current, 'exec-1');
    act(() => result.current.setLtv(40));
    act(() => result.current.clearAmounts('exec-1'));

    expect(result.current.inputs).toEqual({ ...FILLED, ltv: 40 });

    askFor(() => result.current, 'exec-2');
    act(() => result.current.clearAmounts('exec-2'));
    act(() => result.current.setAmount('2'));
    act(() => result.current.clearAmounts('exec-2'));

    expect(result.current.inputs).toMatchObject({ amount: '2' });
  });

  it('forgets a loan that failed: it clears nothing afterwards', () => {
    const { result } = renderHook(() => useLoanFormInputs(), { wrapper });

    askFor(() => result.current, 'exec-1');
    act(() => result.current.forgetLoan('exec-other'));

    expect(result.current.signedLoanId()).toBe('exec-1');

    act(() => result.current.forgetLoan('exec-1'));

    expect(result.current.signedLoanId()).toBeUndefined();

    act(() => result.current.clearAmounts('exec-1'));

    expect(result.current.inputs).toEqual(FILLED);
  });

  it('keeps the same setters across renders', () => {
    const { result } = renderHook(() => useLoanFormInputs(), { wrapper });
    const { setAmount, clearAmounts } = result.current;

    act(() => result.current.setAmount('3'));

    expect(result.current.setAmount).toBe(setAmount);
    expect(result.current.clearAmounts).toBe(clearAmounts);
  });
});
