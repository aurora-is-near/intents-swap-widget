/**
 * A repay's recipe is the market adapter's (`LendingMarketAdapter
 * .repayRecipe`; for Aave, the hosted `aave-v3-repay` action), which owns its
 * id, intent, title, destination and steps: once the debt token has arrived,
 * the intermediary repays its own variable debt with all of it. Aave caps a
 * repay at the debt, so a full repay sends a little more than the debt and
 * the rest stays at the intermediary.
 *
 * `AAVE_REPAY_INTENT` (`markets/aaveV3/config/manageActions.ts`) is what every repay is filed as (`recipe.intent`,
 * echoed in an execution's `metadata.intent`); an in-flight repay is found by
 * it after a reload.
 */

/** What a repay's steps need beyond the step context. */
export type RepayParams = {
  /**
   * Bridge-in only: the asset the user pays with, as in the plan's quote. A
   * hosted action resolves its whole body from it; the runner keeps its own
   * quote and takes only the steps.
   */
  originAsset?: string;
  /**
   * Bridge-in only: the debt-token amount asked of 1Click (`EXACT_OUTPUT`),
   * atomic, as in the plan's quote.
   */
  amount?: string;
  /**
   * A full repay where the protocol takes it by borrow shares (Morpho
   * Blue): the debt's shares, read on-chain, as a decimal string. Shares
   * don't grow with interest, so the read stays good until the run; what
   * arrives must cover their value, and the rest stays at the intermediary.
   * Adapters that cap a repay at the debt (Aave) ignore it.
   */
  shares?: string;
};
