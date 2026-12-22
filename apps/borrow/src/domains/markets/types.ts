import type { AsyncRecipe, Recipe } from '@aurora-is-near/intents-connect';
import type { Address } from 'viem';

import type { SupplyParams } from '@/domains/addCollateral/utils/recipe';
import type { BorrowParams } from '@/domains/borrow/utils/recipe';
import type { RepayParams } from '@/domains/repay/utils/recipe';
import type { WithdrawParams } from '@/domains/withdraw/utils/recipe';

/**
 * The boundary between screens and lending protocols. Screens import only
 * these types (and the hooks built on them), never a protocol's own module.
 *
 * The read side and the borrow recipe (Borrow execution) are declared, and
 * what managing a loan needs (My positions): an on-chain read of one
 * account's position, and the repay, withdraw and supply (Add collateral)
 * recipes. Those are optional: an adapter without them shows its loans read-only.
 */

/** One deployment of a lending protocol on one chain. */
export type LendingMarket = {
  /** `<adapter id>:<chain slug>`, such as `aave-v3:base`. */
  id: string;
  /** The adapter that serves it, such as `aave-v3`. */
  provider: string;
  /** As shown in the market list, such as `Aave`. */
  name: string;
  /**
   * The market as My positions names a loan's, such as `Aave V3`; `name`
   * when unset.
   */
  marketName?: string;
  /** The SDK's chain slug (`EVM_CHAIN_IDS`), such as `base`. */
  chain: string;
  chainId: number;
  /** Such as `Base`. */
  chainLabel: string;
};

/**
 * Why a listed reserve cannot take a new loan now:
 * - `cap-reached`: its supply cap (collateral) or borrow cap (borrow) is
 *   reached; it comes back once there is room.
 * - `coming-soon`: the borrow action (the hosted `aave-v3-borrow`) does
 *   not cover it yet. Takes
 *   the place of `cap-reached` when both hold.
 */
export type ReserveUnavailableReason = 'cap-reached' | 'coming-soon';

/** A reserve that can be supplied as collateral. */
export type CollateralReserve = {
  asset: Address;
  symbol: string;
  decimals: number;
  /** The Intents Connect (1Click) asset id that delivers it. */
  assetId: string;
  /** Max loan-to-value, in basis points (7500 = 75%). */
  maxLtvBps: number;
  /** Loan-to-value at which the position can be liquidated, in bps. */
  liquidationLtvBps: number;
  /** Price of one whole token in the oracle's base currency units. */
  priceBase: bigint;
  /** Listed but not suppliable now, such as when the supply cap is reached. */
  unavailable?: boolean;
  /** Why it is `unavailable`, when the adapter knows. */
  unavailableReason?: ReserveUnavailableReason;
  /**
   * The wrapped native reserve (WETH), counted as supported because the
   * native token is delivered on its chain; it is supplied through Aave's
   * gateway (the borrow recipe replaces approve and supply with one
   * gateway deposit sent the native amount).
   */
  nativeDelivery?: boolean;
};

/** A reserve that can be borrowed. */
export type BorrowReserve = {
  asset: Address;
  symbol: string;
  decimals: number;
  /** The Intents Connect (1Click) asset id that delivers it. */
  assetId: string;
  /** Variable borrow rate as a fraction (0.0485 = 4.85%), not compounded. */
  variableBorrowApr: number;
  /** What can be borrowed now, in token units, after any borrow cap. */
  availableLiquidity: bigint;
  /** Price of one whole token in the oracle's base currency units. */
  priceBase: bigint;
  /** Listed but not borrowable now, such as when the borrow cap is reached. */
  unavailable?: boolean;
  /** Why it is `unavailable`, when the adapter knows. */
  unavailableReason?: ReserveUnavailableReason;
};

/** One market's reserves, all read at the same block. */
export type MarketSnapshot = {
  market: LendingMarket;
  /** The oracle's unit: `priceBase` of 1 in the base currency. */
  baseCurrencyUnit: bigint;
  collateral: CollateralReserve[];
  borrowable: BorrowReserve[];
  /**
   * Reserves no new loan can use (frozen, LTV 0, borrowing disabled, …), but
   * that a loan already in them can still leave: its debt repaid, its
   * collateral withdrawn. Never offered to a new loan.
   */
  closed?: { collateral: CollateralReserve[]; borrowable: BorrowReserve[] };
};

/** What a borrow's recipe is built from: one pair on one market. */
export type BorrowRecipeInput = {
  market: LendingMarket;
  collateral: CollateralReserve;
  borrow: BorrowReserve;
  /**
   * `bridge-in` bridges the user's funds into the collateral first;
   * `steps-only` spends collateral already waiting at the intermediary (a
   * borrow whose borrow step failed after the collateral arrived).
   */
  flow: 'bridge-in' | 'steps-only';
};

/** What a repay's recipe is built from: one debt reserve on one market. */
export type RepayRecipeInput = {
  market: LendingMarket;
  borrow: BorrowReserve;
  /**
   * `bridge-in` bridges the user's funds into the debt token first;
   * `steps-only` repays with debt token already waiting at the intermediary.
   */
  flow: 'bridge-in' | 'steps-only';
};

/** What a withdraw's recipe is built from: one collateral on one market. */
export type WithdrawRecipeInput = {
  market: LendingMarket;
  collateral: CollateralReserve;
};

/** What an Add collateral's recipe is built from: one collateral on one market. */
export type SupplyRecipeInput = {
  market: LendingMarket;
  collateral: CollateralReserve;
  /**
   * `bridge-in` bridges the user's funds into the collateral first;
   * `steps-only` supplies collateral already waiting at the intermediary.
   */
  flow: 'bridge-in' | 'steps-only';
};

/** One account's balances in some reserves of a market, at one block. */
export type MarketUserPosition = {
  blockNumber: bigint;
  /** In the order the reserves were asked for. */
  reserves: {
    asset: Address;
    /** Supplied (the aToken balance, for Aave), atomic, interest included. */
    supplied: bigint;
    /** Variable debt, atomic, interest included. */
    variableDebt: bigint;
    /**
     * The debt as the protocol holds it, in borrow shares, where it does
     * (Morpho Blue): a full repay goes by these, since a repay above the
     * debt reverts there.
     */
    borrowShares?: bigint;
  }[];
};

export interface LendingMarketAdapter {
  /** Such as `aave-v3`. */
  id: string;
  listMarkets(): Promise<LendingMarket[]>;
  getMarketSnapshot(market: LendingMarket): Promise<MarketSnapshot>;
  /**
   * The borrow as an Intents Connect recipe, which owns its id, intent,
   * title, destination and steps (resolved by a hosted action, for Aave): once the collateral has arrived, the
   * intermediary supplies it for itself, borrows `params.borrowAmount`
   * against it and sends that to `params.recipient` (the connected wallet
   * when unset). The service's fee is the API key's fee configuration,
   * never a step. Throws for a market the adapter does not serve, or a pair
   * it cannot borrow.
   */
  borrowRecipe(
    input: BorrowRecipeInput,
  ): Recipe<BorrowParams> | AsyncRecipe<BorrowParams>;
  /**
   * `owner`'s balances in `assets` on `market`, read on-chain at one block:
   * what a repay or withdraw is sized from.
   */
  readUserPosition?(
    market: LendingMarket,
    owner: Address,
    assets: readonly Address[],
  ): Promise<MarketUserPosition>;
  /**
   * The repay as an Intents Connect recipe (bridge-in or steps-only): once
   * the debt token has arrived, the intermediary repays its own variable
   * debt in `input.borrow` with all of it. Left out while the adapter cannot
   * repay (for Aave, until the hosted action is pinned). Throws for a market
   * it does not serve or a reserve it cannot repay.
   */
  repayRecipe?(
    input: RepayRecipeInput,
  ): Recipe<RepayParams> | AsyncRecipe<RepayParams>;
  /**
   * The withdraw as an out-operation recipe: the intermediary withdraws all
   * of its `input.collateral` (`ctx.amount` is what the runner expects it to
   * release) and 1Click pays it out to `params.recipient`. Left out while
   * the adapter cannot withdraw. Throws as `repayRecipe` does.
   */
  withdrawRecipe?(
    input: WithdrawRecipeInput,
  ): Recipe<WithdrawParams> | AsyncRecipe<WithdrawParams>;
  /**
   * Add collateral as an Intents Connect recipe (bridge-in or steps-only):
   * once the collateral has arrived, the intermediary supplies all of it to
   * the market for itself. Left out while the adapter cannot (for Aave,
   * until the hosted action is pinned). Throws as `repayRecipe` does.
   */
  supplyRecipe?(
    input: SupplyRecipeInput,
  ): Recipe<SupplyParams> | AsyncRecipe<SupplyParams>;
}
