import { devPin } from '../../config/actionPins';
import type { ActionPin } from '../../config/actionPins';
import type { MorphoMarket } from './registry';

/**
 * The hosted actions Borrow runs Morpho Blue loans through
 * (aurora-is-near/intents-connect-actions, `actions/morpho-blue-*-v1`, PRs
 * #7 to #10 into `demo`). Each picks its market by `collateral` plus the
 * loan token (`borrowAsset` / `debtAsset`), as `MORPHO_BLUE_MARKETS` lists:
 * - `morpho-blue-borrow`: [wrap ETH], approve, `supplyCollateral`, then
 *   `borrow` straight to the recipient.
 * - `morpho-blue-repay`: approve, then `repay` by assets, or by borrow
 *   shares (`shares`) to clear the debt: Morpho reverts on a repay above
 *   the debt, where Aave caps it.
 * - `morpho-blue-withdraw` (out-operation): `withdrawCollateral`, [unwrap
 *   ETH]; with `payoutStep: false` the runner pays out.
 * - `morpho-blue-supply`: the borrow's supply steps alone (Add collateral).
 *
 * Hashes as the demo actions API publishes them, which
 * `__tests__/morphoActions.contract.test.ts` checks live. In `vite dev`
 * `VITE_MORPHO_*_ACTION` (`id@version#sha256`) sets a pin, to try a staging
 * action.
 */

export const MORPHO_BORROW_ACTION: ActionPin = devPin(
  import.meta.env.VITE_MORPHO_BORROW_ACTION,
) ?? {
  id: 'morpho-blue-borrow',
  version: 1,
  sha256Hash:
    'c301aa69b661b01816c05da7b80e623120e2381d48b6d917fd980d2908e1cc84',
};

export const MORPHO_REPAY_ACTION: ActionPin = devPin(
  import.meta.env.VITE_MORPHO_REPAY_ACTION,
) ?? {
  id: 'morpho-blue-repay',
  version: 1,
  sha256Hash:
    '3c6acafd3410befcb80dd10c9eca36cafb71a5849eb839d8fb803ca715c42ebf',
};

export const MORPHO_WITHDRAW_ACTION: ActionPin = devPin(
  import.meta.env.VITE_MORPHO_WITHDRAW_ACTION,
) ?? {
  id: 'morpho-blue-withdraw',
  version: 1,
  sha256Hash:
    'b2e8b1e47f1f486210771d078608dadd446514b37b0858bb906efea36126a1f2',
};

export const MORPHO_SUPPLY_ACTION: ActionPin = devPin(
  import.meta.env.VITE_MORPHO_SUPPLY_ACTION,
) ?? {
  id: 'morpho-blue-supply',
  version: 1,
  sha256Hash:
    '6857b3e7001db80e34e742025d91acff881a13f2f3fa338847859f04df12502f',
};

/** What each run is filed as (`execution.metadata.intent`). */
export const MORPHO_BORROW_INTENT = 'morpho_borrow';
export const MORPHO_REPAY_INTENT = 'morpho_repay';
export const MORPHO_WITHDRAW_INTENT = 'morpho_withdraw';
export const MORPHO_SUPPLY_INTENT = 'morpho_supply';

/** The titles the actions file runs under (`execution.metadata.title`). */
export const morphoBorrowTitle = (market: MorphoMarket): string =>
  `Borrow ${market.loan.label} against ${market.collateral.label} on Morpho ${market.chainLabel}`;

export const morphoRepayTitle = (market: MorphoMarket): string =>
  `Repay ${market.loan.label} on Morpho ${market.chainLabel}`;

export const morphoWithdrawTitle = (market: MorphoMarket): string =>
  `Withdraw ${market.collateral.label} from Morpho ${market.chainLabel}`;

export const morphoSupplyTitle = (market: MorphoMarket): string =>
  `Add ${market.collateral.label} collateral on Morpho ${market.chainLabel}`;
