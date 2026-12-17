/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Reown project id; the wallet package's shared id when unset. */
  readonly VITE_REOWN_PROJECT_ID?: string;
  /** Intents Connect API; the alpha API when unset. */
  readonly VITE_INTENTS_CONNECT_API_URL?: string;
  /** Hosted actions API (borrow steps); the demo deployment when unset. */
  readonly VITE_INTENTS_CONNECT_ACTIONS_API_URL?: string;
  /** Base JSON-RPC for Aave market reads; publicnode when unset. */
  readonly VITE_RPC_URL_BASE?: string;
  /** Arbitrum One JSON-RPC for Aave market reads; publicnode when unset. */
  readonly VITE_RPC_URL_ARB?: string;
  /** Polygon JSON-RPC for Aave market reads; publicnode when unset. */
  readonly VITE_RPC_URL_POL?: string;
  /** The API key (public): Intents Connect create calls and balances. */
  readonly VITE_INTENTS_API_KEY?: string;
  /** Alchemy key (public): wallet balances and market reads; public RPCs when unset. */
  readonly VITE_ALCHEMY_API_KEY?: string;
  /** Dev only: an address whose positions My positions shows instead. */
  readonly VITE_DEBUG_POSITIONS_OWNER?: string;
  /** Dev only: the `aave-v3-repay` pin to use, as `id@version#sha256`. */
  readonly VITE_AAVE_REPAY_ACTION?: string;
  /** Dev only: the `aave-v3-withdraw` pin to use, as `id@version#sha256`. */
  readonly VITE_AAVE_WITHDRAW_ACTION?: string;
  /** Dev only: the `aave-v3-supply` pin to use, as `id@version#sha256`. */
  readonly VITE_AAVE_SUPPLY_ACTION?: string;
  /** Dev only: the `morpho-blue-borrow` pin to use, as `id@version#sha256`. */
  readonly VITE_MORPHO_BORROW_ACTION?: string;
  /** Dev only: the `morpho-blue-repay` pin to use, as `id@version#sha256`. */
  readonly VITE_MORPHO_REPAY_ACTION?: string;
  /** Dev only: the `morpho-blue-withdraw` pin to use, as `id@version#sha256`. */
  readonly VITE_MORPHO_WITHDRAW_ACTION?: string;
  /** Dev only: the `morpho-blue-supply` pin to use, as `id@version#sha256`. */
  readonly VITE_MORPHO_SUPPLY_ACTION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
