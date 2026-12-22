import type { Address, Hex } from 'viem';

/**
 * The Morpho Blue markets Borrow lends through: one isolated market per pair
 * (one loan token, one collateral, an oracle, an interest rate model and a
 * liquidation LTV, its id the hash of those five). They mirror `MARKETS` in
 * the hosted actions' scripts (`actions/morpho-blue-*-v1/script.star` in
 * aurora-is-near/intents-connect-actions), which pick a market by its
 * collateral and loan token symbols; the live contract test checks the two
 * agree. Parameters read from `idToMarketParams` on 2026-12-17.
 *
 * Base only: Arbitrum and Polygon have Morpho Blue too and need only rows
 * here and in the scripts; Optimism waits on Intents Connect running steps
 * there.
 */

/** A market's token, as the actions take it and Borrow shows it. */
export type MorphoToken = {
  /** The actions' input symbol, such as `ETH`. */
  input: string;
  /** In the actions' titles, such as `ETH`. */
  label: string;
  /**
   * As the snapshot lists it: the token Morpho holds, so WETH for
   * natively delivered ETH, as Aave's reserve is.
   */
  symbol: string;
  /** The token Morpho holds (WETH for ETH). */
  address: Address;
  decimals: number;
  /** Delivered as the chain's gas token and wrapped before it is supplied. */
  native: boolean;
  /** The 1Click asset id that delivers it. */
  assetId: string;
};

export type MorphoMarket = {
  /** Readable, in `LendingMarket.id`: `morpho-blue:<chain>:<slug>`. */
  slug: string;
  /** The market id, `keccak256(marketParams)`. */
  id: Hex;
  /** The SDK's chain slug (`EVM_CHAIN_IDS`). */
  chain: 'base';
  chainId: number;
  chainLabel: string;
  /** The Morpho Blue singleton. */
  morpho: Address;
  loan: MorphoToken;
  collateral: MorphoToken;
  oracle: Address;
  irm: Address;
  /** Liquidation LTV, 1e18-scaled (0.86e18 = 86%). */
  lltv: bigint;
};

const BASE = {
  chain: 'base',
  chainId: 8453,
  chainLabel: 'Base',
  morpho: '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb',
} as const;

const BASE_USDC: MorphoToken = {
  input: 'USDC',
  label: 'USDC',
  symbol: 'USDC',
  address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  decimals: 6,
  native: false,
  assetId: 'nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near',
};

/** The adaptive curve IRM every whitelisted market uses. */
const ADAPTIVE_CURVE_IRM: Address =
  '0x46415998764C29aB2a25CbeA6254146D50D22687';

export const MORPHO_BLUE_MARKETS: readonly MorphoMarket[] = [
  {
    ...BASE,
    slug: 'weth-usdc',
    id: '0x8793cf302b8ffd655ab97bd1c695dbd967807e8367a65cb2f4edaf1380ba1bda',
    loan: BASE_USDC,
    collateral: {
      input: 'ETH',
      label: 'ETH',
      symbol: 'WETH',
      address: '0x4200000000000000000000000000000000000006',
      decimals: 18,
      native: true,
      assetId: 'nep141:base.omft.near',
    },
    oracle: '0xFEa2D58cEfCb9fcb597723c6bAE66fFE4193aFE4',
    irm: ADAPTIVE_CURVE_IRM,
    lltv: 860_000_000_000_000_000n,
  },
  {
    ...BASE,
    slug: 'cbbtc-usdc',
    id: '0x9103c3b4e834476c9a62ea009ba2c884ee42e94e6e314a26f04d312434191836',
    loan: BASE_USDC,
    collateral: {
      input: 'cbBTC',
      label: 'cbBTC',
      symbol: 'cbBTC',
      address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf',
      decimals: 8,
      native: false,
      assetId:
        'nep141:base-0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf.omft.near',
    },
    oracle: '0x663BECd10daE6C4A3Dcd89F1d76c1174199639B9',
    irm: ADAPTIVE_CURVE_IRM,
    lltv: 860_000_000_000_000_000n,
  },
];

/** `MarketParams` as Morpho's calls take it. */
export const marketParamsOf = (market: MorphoMarket) =>
  ({
    loanToken: market.loan.address,
    collateralToken: market.collateral.address,
    oracle: market.oracle,
    irm: market.irm,
    lltv: market.lltv,
  }) as const;
