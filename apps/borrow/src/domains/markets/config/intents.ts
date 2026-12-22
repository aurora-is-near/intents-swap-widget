import { AAVE_BORROW_INTENT } from '../aaveV3/config/borrowAction';
import {
  AAVE_REPAY_INTENT,
  AAVE_SUPPLY_INTENT,
  AAVE_WITHDRAW_INTENT,
} from '../aaveV3/config/manageActions';
import {
  MORPHO_BORROW_INTENT,
  MORPHO_REPAY_INTENT,
  MORPHO_SUPPLY_INTENT,
  MORPHO_WITHDRAW_INTENT,
} from '../morphoBlue/config/actions';

/**
 * What each of Borrow's runs is filed as (`execution.metadata.intent`), for
 * every market adapter: an in-flight run is found by these after a reload,
 * and told apart from another app's runs on the same wallet.
 */
export const BORROW_INTENTS: readonly string[] = [
  AAVE_BORROW_INTENT,
  MORPHO_BORROW_INTENT,
];

export const REPAY_INTENTS: readonly string[] = [
  AAVE_REPAY_INTENT,
  MORPHO_REPAY_INTENT,
];

export const WITHDRAW_INTENTS: readonly string[] = [
  AAVE_WITHDRAW_INTENT,
  MORPHO_WITHDRAW_INTENT,
];

export const SUPPLY_INTENTS: readonly string[] = [
  AAVE_SUPPLY_INTENT,
  MORPHO_SUPPLY_INTENT,
];

/** Whether `intent` (as an execution's metadata holds it) is one of `intents`. */
export const isIntentOf = (
  intents: readonly string[],
  intent: unknown,
): boolean => typeof intent === 'string' && intents.includes(intent);
