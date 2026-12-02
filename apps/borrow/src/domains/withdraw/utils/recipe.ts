/**
 * A withdraw's recipe is the market adapter's (`LendingMarketAdapter
 * .withdrawRecipe`; for Aave, the hosted `aave-v3-withdraw` out-operation),
 * which owns its id, intent, title, destination and steps: the intermediary
 * withdraws all of its collateral from the market, and 1Click pays it out to
 * the recipient.
 *
 * `AAVE_WITHDRAW_INTENT` (`markets/aaveV3/config/manageActions.ts`) is what every withdraw is filed as (`recipe.intent`,
 * echoed in an execution's `metadata.intent`).
 */

/** What a withdraw's steps need beyond the step context. */
export type WithdrawParams = {
  /** Where 1Click pays the collateral out, as in the plan's quote. */
  recipient: string;
  /** The asset it is paid out as, as in the plan's quote. */
  destinationAsset: string;
};
