import type { TokenOption } from '@aurora-is-near/ui-kit';

import btcIcon from '@/assets/icons/btc.svg';
import ethIcon from '@/assets/icons/eth.svg';
import polIcon from '@/assets/icons/pol.svg';
import usdcIcon from '@/assets/icons/usdc.svg';
import usdtIcon from '@/assets/icons/usdt.svg';
import wbtcIcon from '@/assets/icons/wbtc.svg';
import type { FundingAsset } from '@/domains/wallet/types';

import { chainOf } from '../../utils/chains';
import { formatAtomic, USD_CENTS, USD_ROUND } from '../../utils/loanFormat';
import type { ReserveAsset } from '../../model/reserveAssets';

/**
 * Token marks by symbol: the artboard's letters and colours (lines
 * 1103–1124); WETH takes ETH's colours. Others: two letters on `sf2`. The
 * letters stay behind a logo, shown while it loads and if it fails.
 */
const MARKS: Record<string, { label: string; bg: string; fg: string }> = {
  wsteth: { label: 'ws', bg: '#BFE3FF', fg: '#0B3350' },
  eth: { label: 'ET', bg: '#DAD9F7', fg: '#25235C' },
  weth: { label: 'WE', bg: '#DAD9F7', fg: '#25235C' },
  weeth: { label: 'we', bg: '#E3D4F7', fg: '#3B1F63' },
  reth: { label: 'rE', bg: '#FFD9B8', fg: '#5B2A05' },
  wbtc: { label: 'WB', bg: '#FFE2A8', fg: '#4A3000' },
  btc: { label: 'BT', bg: '#FFE2A8', fg: '#4A3000' },
  pol: { label: 'PO', bg: '#E5D3FF', fg: '#3A1B66' },
  cbbtc: { label: 'cb', bg: '#C9D7FF', fg: '#14275E' },
  susds: { label: 'sU', bg: '#FFD0E4', fg: '#5E0B33' },
  usds: { label: 'US', bg: '#D3F2DF', fg: '#0C4325' },
  usdc: { label: 'UC', bg: '#C7E0FF', fg: '#0B2E5C' },
  dai: { label: 'DA', bg: '#FFE9A8', fg: '#4A3800' },
  usdt: { label: 'UT', bg: '#C6EBDD', fg: '#0B4033' },
  gho: { label: 'GH', bg: '#E5D3FF', fg: '#3A1B66' },
};

/** cbBTC's logo, the swap widget's: the one asset without a local file. */
const CBBTC_LOGO_URL =
  'https://s2.coinmarketcap.com/static/img/coins/128x128/32994.png';

/**
 * Token logos by symbol, the swap widget's: wrapped tokens take their
 * native token's (WETH as ETH, WPOL as POL) and USDT0 takes USDT's.
 * Bridged USDC.e has none: it keeps its letters, so it is not mistaken for
 * native USDC.
 */
const LOGOS: Record<string, string> = {
  eth: ethIcon,
  weth: ethIcon,
  btc: btcIcon,
  wbtc: wbtcIcon,
  cbbtc: CBBTC_LOGO_URL,
  pol: polIcon,
  wpol: polIcon,
  usdc: usdcIcon,
  usdt: usdtIcon,
  usdt0: usdtIcon,
};

/** A token's logo by symbol, if Borrow has one. */
const logoOf = (symbol: string): string | undefined =>
  LOGOS[symbol.toLowerCase()];

export const markOf = (symbol: string): TokenOption['mark'] => ({
  ...(MARKS[symbol.toLowerCase()] ?? {
    label: symbol.slice(0, 2),
    bg: 'var(--sf2)',
    fg: 'var(--ink)',
  }),
  src: logoOf(symbol),
});

/**
 * The Supply picker's group chips (line 1162). "Stocks" is left out (Borrow
 * lists none) and so is "Stables": Aave gives every stablecoin an LTV of 0
 * on the markets Borrow uses (Base, Arbitrum, Polygon, read 2026-11-30), so
 * none can be supplied as collateral and the chip would never match.
 */
export const GROUPS = [
  { id: 'all', label: 'All', icon: undefined },
  { id: 'eth', label: 'ETH', icon: ethIcon },
  { id: 'btc', label: 'BTC', icon: btcIcon },
] as const;

type Group = (typeof GROUPS)[number]['id'];

/** A token's group by its symbol: wstETH is ETH, cbBTC is BTC; others none. */
export const groupOf = (symbol: string): Group | undefined => {
  if (/btc/i.test(symbol)) {
    return 'btc';
  }

  return /eth/i.test(symbol) ? 'eth' : undefined;
};

export const ALL = 'all';

/**
 * One wallet balance as a picker row: its chain, balance and USD value. The
 * balance is the number alone: the row already names the token, and the
 * room goes to the name beside it.
 */
export const fundingOption = (asset: FundingAsset): TokenOption => ({
  id: asset.assetId,
  symbol: asset.symbol,
  mark: markOf(asset.symbol),
  chainsLabel: chainOf(asset.chain).name,
  priceLabel: '',
  balanceLabel: formatAtomic(asset.amount, asset.decimals),
  balanceUsdLabel:
    asset.usdValue === undefined
      ? undefined
      : `$${USD_CENTS.format(asset.usdValue)}`,
  unavailableReason: asset.unavailableReason,
});

/**
 * A reserve as a picker row: the chains of its markets, each once (unless
 * `chains` is off; Morpho lists several markets on one chain), and its
 * price; disabled, "Coming soon", when the borrow action does not cover it
 * yet. The artboards draw no such row, so it takes the funding
 * picker's disabled-with-reason treatment ("Not supported yet"). The Borrow
 * picker leaves the chains out: the loan's chain is chosen for it, by route
 * and rate, not picked with the asset.
 */
export const reserveOption = (
  asset: ReserveAsset,
  { chains = true }: { chains?: boolean } = {},
): TokenOption => ({
  id: asset.symbol,
  symbol: asset.symbol,
  mark: markOf(asset.symbol),
  chainsLabel: chains
    ? [...new Set(asset.markets.map(({ chainLabel }) => chainLabel))].join(
        ' · ',
      )
    : undefined,
  priceLabel: `$${(asset.priceUsd > 10 ? USD_ROUND : USD_CENTS).format(asset.priceUsd)}`,
  unavailableReason: asset.comingSoon ? 'Coming soon' : undefined,
});

export type FilterValue = { group: Group; chain: string };

export const ALL_FILTERS: FilterValue = { group: ALL, chain: ALL };

export const passes = (filter: FilterValue, symbol: string, chains: string[]) =>
  (filter.group === ALL || groupOf(symbol) === filter.group) &&
  (filter.chain === ALL || chains.includes(filter.chain));

export const unique = (values: readonly string[]) => [...new Set(values)];
