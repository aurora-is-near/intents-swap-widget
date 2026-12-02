import { readEnv } from '@/env';

import type { AaveBorrowToken } from './borrowAction';

/**
 * The hosted actions My positions manages Aave loans through, beside the
 * borrow's (`borrowAction.ts`):
 * - `aave-v3-repay` (bridge-in, and steps-only): the intermediary approves
 *   the Pool for what arrived and repays its own variable debt with it
 *   (`Pool.repay(asset, {MIN_AMOUNT_OUT}, 2, {INTERMEDIARY})`). Aave caps a
 *   repay at the debt, so a full repay's surplus stays at the intermediary.
 * - `aave-v3-withdraw` (out-operation): the intermediary withdraws exactly
 *   `amount` of its collateral (`Pool.withdraw`, or the gateway's
 *   `withdrawETH` for native collateral), and 1Click pays it out. With
 *   `payoutStep: false` the action leaves the payout to the runner.
 * - `aave-v3-supply` (bridge-in, and steps-only): the intermediary supplies
 *   what arrived as more collateral for itself (`Pool.supply(asset,
 *   {MIN_AMOUNT_OUT}, {INTERMEDIARY}, 0)`, or the gateway's `depositETH` for
 *   native collateral): Add collateral.
 *
 * Sources: aurora-is-near/intents-connect-actions, `actions/aave-v3-repay-v1`
 * `actions/aave-v3-withdraw-v1` and `actions/aave-v3-supply-v1` (PRs #4, #5
 * and #6 into `demo`).
 *
 * Their tokens are the borrow action's (`AAVE_BORROW_MARKETS`): a loan Borrow
 * opened is repaid in its borrow token and withdrawn as its collateral.
 *
 * Without a pin the adapter has no recipe and My positions keeps the loan
 * read-only. In `vite dev` a pin can be set as `id@version#sha256` in
 * `VITE_AAVE_REPAY_ACTION` / `VITE_AAVE_WITHDRAW_ACTION` /
 * `VITE_AAVE_SUPPLY_ACTION`, to try a staging action.
 */

/** A hosted action as the app pins it: resolved only with this hash. */
export type ActionPin = {
  readonly id: string;
  readonly version: number;
  readonly sha256Hash: string;
};

/** Published pins, as the demo actions API lists them (2026-12-01). */
const PUBLISHED_REPAY_ACTION: ActionPin | undefined = {
  id: 'aave-v3-repay',
  version: 1,
  sha256Hash:
    'f1648e37af176eff000a578bc97f9573c162190b1797c8fd0179a426ef8394cd',
};

const PUBLISHED_WITHDRAW_ACTION: ActionPin | undefined = {
  id: 'aave-v3-withdraw',
  version: 1,
  sha256Hash:
    'd1d3a4e221eb213bb4e22b90c8e0f5814c554af681871b15912730f9e4635ab5',
};

const PUBLISHED_SUPPLY_ACTION: ActionPin | undefined = {
  id: 'aave-v3-supply',
  version: 1,
  sha256Hash:
    '9f1f38a23b481d3e1fb8dd8744d72b7eb449bf5ea8cb9b1a57a3664d1f8c92ad',
};

/** `id@version#sha256` as a pin; `undefined` for anything else. */
export const parseActionPin = (
  value: string | undefined,
): ActionPin | undefined => {
  const match = /^([\w-]+)@(\d+)#([0-9a-f]{64})$/.exec(value ?? '');

  return match
    ? { id: match[1]!, version: Number(match[2]), sha256Hash: match[3]! }
    : undefined;
};

const devPin = (value: string | undefined) =>
  import.meta.env.DEV ? parseActionPin(readEnv(value)) : undefined;

/** The repay action's pin, or `undefined` while there is none. */
export const REPAY_ACTION: ActionPin | undefined =
  devPin(import.meta.env.VITE_AAVE_REPAY_ACTION) ?? PUBLISHED_REPAY_ACTION;

/** The withdraw action's pin, or `undefined` while there is none. */
export const WITHDRAW_ACTION: ActionPin | undefined =
  devPin(import.meta.env.VITE_AAVE_WITHDRAW_ACTION) ??
  PUBLISHED_WITHDRAW_ACTION;

/** The supply (Add collateral) action's pin, or `undefined` while there is none. */
export const SUPPLY_ACTION: ActionPin | undefined =
  devPin(import.meta.env.VITE_AAVE_SUPPLY_ACTION) ?? PUBLISHED_SUPPLY_ACTION;

/** What every repay is filed as (`execution.metadata.intent`). */
export const AAVE_REPAY_INTENT = 'aave_repay';

/** What every withdraw is filed as (`execution.metadata.intent`). */
export const AAVE_WITHDRAW_INTENT = 'aave_withdraw';

/** What every Add collateral is filed as (`execution.metadata.intent`). */
export const AAVE_SUPPLY_INTENT = 'aave_supply';

/** The title the action files a repay under (`execution.metadata.title`). */
export const aaveRepayTitle = (
  market: { chainLabel: string },
  borrow: Pick<AaveBorrowToken, 'label'>,
): string => `Repay ${borrow.label} on Aave ${market.chainLabel}`;

/** The title the action files a withdraw under. */
export const aaveWithdrawTitle = (
  market: { chainLabel: string },
  collateral: Pick<AaveBorrowToken, 'label'>,
): string => `Withdraw ${collateral.label} from Aave ${market.chainLabel}`;

/** The title the action files an Add collateral under. */
export const aaveSupplyTitle = (
  market: { chainLabel: string },
  collateral: Pick<AaveBorrowToken, 'label'>,
): string => `Add ${collateral.label} collateral on Aave ${market.chainLabel}`;
