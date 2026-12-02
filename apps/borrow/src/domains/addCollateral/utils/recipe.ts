/**
 * An Add collateral's recipe is the market adapter's (`LendingMarketAdapter
 * .supplyRecipe`; for Aave, the hosted `aave-v3-supply` action), which owns
 * its id, intent, title, destination and steps: once the collateral has
 * arrived, the intermediary supplies all of it to the market for itself.
 *
 * `AAVE_SUPPLY_INTENT` (`markets/aaveV3/config/manageActions.ts`) is what
 * every Add collateral is filed as (`recipe.intent`, echoed in an
 * execution's `metadata.intent`); one in flight is found by it after a
 * reload.
 */

/** What an Add collateral's steps need beyond the step context. */
export type SupplyParams = {
  /**
   * Bridge-in only: the asset the user pays with, as in the plan's quote. A
   * hosted action resolves its whole body from it; the runner keeps its own
   * quote and takes only the steps.
   */
  originAsset?: string;
  /**
   * Bridge-in only: what the user pays (`EXACT_INPUT`), in the origin
   * token's atomic units, as in the plan's quote.
   */
  amount?: string;
};
