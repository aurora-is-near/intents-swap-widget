import { machine } from '@/machine/machine';
import type { Context } from '@/machine/context';
import type { Machine } from '@/machine/machine';
import { quoteReset } from './quoteReset';
import { reset, type ResetPayload } from './reset';
import { tokenSelectRotate } from './tokenSelectRotate';
import { errorSet, type ErrorSetPayload } from './errorSet';
import { quoteSet, type QuoteSetPayload } from './quoteSet';
import { addressSet, type AddressSetPayload } from './addressSet';
import { maxSlippageSet, type MaxSlippageSetPayload } from './maxSlippageSet';
import {
  refundToAddressSet,
  type RefundToAddressSetPayload,
} from './refundToAddressSet';
import { tokenSelect, type TokenSelectPayload } from './tokenSelect';
import { tokenSetAmount, type TokenSetAmountPayload } from './tokenSetAmount';
import {
  tokenSetDefault,
  type TokenSetDefaultPayload,
} from './tokenSetDefault';
import { quoteSetStatus, type QuoteSetStatusPayload } from './quoteSetStatus';
import { depositTypeSet, type DepositTypeSetPayload } from './depositTypeSet';
import { externalDepositTxSet } from './externalDepositTxSet';
import { retryExternalDeposit } from './retryExternalDeposit';
import {
  type InputsValidatingPayload,
  setInputsValidating,
} from './setInputsValidating';
import {
  validateDryInputs,
  validateExternalInputs,
  validateInternalInputs,
} from './validateInputs';
import {
  walletAddressSet,
  type WalletAddressSetPayload,
} from './walletAddressSet';
import {
  tokenSetBalance,
  type TokenSetBalancePayload,
} from './tokenSetBalance';
import {
  transferSetStatus,
  type TransferSetStatusPayload,
} from './transferSetStatus';
import {
  unsupportedChainSet,
  type UnsupportedChainSetPayload,
} from './unsupportedChainSet';
import {
  sendAddressNewAccountSet,
  type SendAddressNewAccountSetPayload,
} from './sendAddressNewAccountSet';
import {
  confidentialModeSet,
  type ConfidentialModeSetPayload,
} from './confidentialModeSet';
import { confidentialTokensUnset } from './confidentialTokensUnset';

export type TradeEvents = {
  reset: ResetPayload;
  tokenSelectRotate: null;
  validateDryInputs: null;
  validateExternalInputs: null;
  validateInternalInputs: null;
  tokenSelect: TokenSelectPayload;
  tokenSetAmount: TokenSetAmountPayload;
  tokenSetDefault: TokenSetDefaultPayload;
  tokenSetBalance: TokenSetBalancePayload;
  addressSet: AddressSetPayload;
  sendAddressNewAccountSet: SendAddressNewAccountSetPayload;
  refundToAddressSet: RefundToAddressSetPayload;
  maxSlippageSet: MaxSlippageSetPayload;
  errorSet: ErrorSetPayload;
  quoteSet: QuoteSetPayload;
  quoteReset: null;
  depositTypeSet: DepositTypeSetPayload;
  externalDepositTxSet: boolean | undefined;
  retryExternalDeposit: null;
  quoteSetStatus: QuoteSetStatusPayload;
  transferSetStatus: TransferSetStatusPayload;
  walletAddressSet: WalletAddressSetPayload;
  setInputsValidating: InputsValidatingPayload;
  unsupportedChainSet: UnsupportedChainSetPayload;
  confidentialModeSet: ConfidentialModeSetPayload;
  confidentialTokensUnset: null;
};

const onEvent = <E extends keyof TradeEvents>(
  event: E,
  handler: (ctx: Context, payload: TradeEvents[E], m: Machine) => void,
) => {
  return machine.on(event, (ctx, payload) =>
    handler(ctx, payload as TradeEvents[E], machine),
  );
};

export const registerEvents = () => {
  onEvent('quoteSetStatus', quoteSetStatus);
  onEvent('walletAddressSet', walletAddressSet);
  onEvent('transferSetStatus', transferSetStatus);
  onEvent('tokenSelectRotate', tokenSelectRotate);
  onEvent('tokenSetBalance', tokenSetBalance);
  onEvent('tokenSetAmount', tokenSetAmount);
  onEvent('tokenSetDefault', tokenSetDefault);
  onEvent('depositTypeSet', depositTypeSet);
  onEvent('setInputsValidating', setInputsValidating);
  onEvent('externalDepositTxSet', externalDepositTxSet);
  onEvent('retryExternalDeposit', retryExternalDeposit);
  onEvent('tokenSelect', tokenSelect);
  onEvent('addressSet', addressSet);
  onEvent('sendAddressNewAccountSet', sendAddressNewAccountSet);
  onEvent('maxSlippageSet', maxSlippageSet);
  onEvent('refundToAddressSet', refundToAddressSet);
  onEvent('errorSet', errorSet);
  onEvent('quoteSet', quoteSet);
  onEvent('quoteReset', quoteReset);
  onEvent('reset', reset);
  onEvent('unsupportedChainSet', unsupportedChainSet);
  onEvent('confidentialModeSet', confidentialModeSet);
  onEvent('confidentialTokensUnset', confidentialTokensUnset);

  // use with caution since these just return a boolean flag and set
  // a specific error to the context
  //
  // DO NOT USE IT FOR CONTEXT CHECKS
  // - use guards (runtime validation) if you mutate context or move state
  // - use state narrowing (no runtime validation) if you check context to just read from it
  onEvent('validateDryInputs', validateDryInputs);
  onEvent('validateExternalInputs', validateExternalInputs);
  onEvent('validateInternalInputs', validateInternalInputs);
};
