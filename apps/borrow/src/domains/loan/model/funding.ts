import { parseUnits } from 'viem';

import { tokenAmountToUsd } from '@/domains/markets/utils/format';
import type {
  CollateralReserve,
  MarketSnapshot,
} from '@/domains/markets/types';
import type { FundingAsset, FundingAssets } from '@/domains/wallet/types';

import { collateralFor } from './collateral';
import {
  decimalsOf,
  DEFAULT_PAIR,
  fundsAsItself,
  isPickable,
  pickableBySymbol,
} from './reserveAssets';
import type { CollateralChoice } from './collateral';
import type { ReserveAsset } from './reserveAssets';

/*
 * What the loan is funded with: the wallet balance (or, not connected, the
 * collateral picked), the typed amount, and what it is worth.
 */

/** What the Supply picker funds the loan with. */
export type Funding = {
  /** The wallet balance picked; `undefined` while not connected or none is held. */
  asset: FundingAsset | undefined;
  symbol: string;
  decimals: number;
};

/** `parseUnits` for what `AmountInput` lets through; `0n` for a partial value. */
export const toAtomic = (amount: string, decimals: number): bigint => {
  try {
    return amount === '' || amount === '.' ? 0n : parseUnits(amount, decimals);
  } catch {
    return 0n;
  }
};

/** `amount` from `from` decimals to `to` decimals, rounded down. */
export const rescale = (amount: bigint, from: number, to: number) =>
  to >= from
    ? amount * 10n ** BigInt(to - from)
    : amount / 10n ** BigInt(from - to);

/** The held balances the Supply picker offers, and whether they are known. */
export type SupplyFunding = Pick<FundingAssets, 'rows' | 'status'>;

/**
 * The held balances a provider takes as collateral as themselves: the same
 * token as a collateral reserve, or a native token for the reserve it is
 * supplied as (ETH for WETH, POL for WPOL, BTC for cbBTC), on whichever
 * chain the wallet holds it;
 * 1Click brings it to the market's chain. Anything else (SOL, a meme token)
 * is left out, never converted. A balance whose reserve the borrow action
 * covers on no chain yet stays listed, disabled as "Coming soon", as the
 * reserve is in the picker while not connected.
 *
 * The rows depend on the markets, so read balances stay `loading` until
 * every market has settled.
 */
export const supplyFunding = ({
  fundingAssets,
  collateralAssets,
  marketsSettled,
}: {
  fundingAssets: SupplyFunding;
  /** The collateral reserves across the markets (`reserveAssets`). */
  collateralAssets: readonly ReserveAsset[];
  marketsSettled: boolean;
}): SupplyFunding => ({
  rows: fundingAssets.rows.flatMap((row): FundingAsset[] => {
    // Pickable reserves come before "Coming soon" ones, so the first match
    // is pickable when any is.
    const reserve = collateralAssets.find(({ symbol }) =>
      fundsAsItself(symbol, row.symbol),
    );

    if (!reserve) {
      return [];
    }

    return reserve.comingSoon && row.unavailableReason === undefined
      ? [{ ...row, unavailableReason: 'Coming soon' }]
      : [row];
  }),
  status:
    fundingAssets.status === 'ready' && !marketsSettled
      ? 'loading'
      : fundingAssets.status,
});

/**
 * The funding: a held balance when connected (the pick, else the most
 * valuable one that can fund a loan); otherwise the collateral picked while
 * a market can still take it (it is not "Coming soon" or capped since), else
 * the default (WETH), else any collateral a market takes. Its decimals are the balance's, else the collateral
 * reserve's, else 18.
 */
export const pickFunding = ({
  connected,
  rows,
  fundingId,
  collateralPick,
  collateralAssets,
}: {
  connected: boolean;
  /** The wallet's balance rows, most valuable first. */
  rows: readonly FundingAsset[];
  /** The balance picked (by asset id), when connected. */
  fundingId: string | undefined;
  /** The collateral symbol picked, when not connected. */
  collateralPick: string | undefined;
  collateralAssets: readonly ReserveAsset[];
}): Funding => {
  const available = rows.filter(
    ({ unavailableReason }) => unavailableReason === undefined,
  );

  const held = connected
    ? (available.find(({ assetId }) => assetId === fundingId) ?? available[0])
    : undefined;

  const picked =
    connected || collateralPick === undefined
      ? undefined
      : pickableBySymbol(collateralAssets, collateralPick)?.symbol;

  // The default, or any pickable collateral when the default is not.
  const fallback =
    pickableBySymbol(collateralAssets, DEFAULT_PAIR.collateral) ??
    collateralAssets.find(isPickable);

  const symbol =
    held?.symbol ?? picked ?? fallback?.symbol ?? DEFAULT_PAIR.collateral;

  return {
    asset: held,
    symbol,
    decimals: held?.decimals ?? decimalsOf(collateralAssets, symbol, 18),
  };
};

/**
 * The typed amount in dollars. A wallet balance is priced by 1Click (its
 * USD value over its amount); with no balance or no 1Click price, it falls
 * back to the collateral's oracle price.
 */
const amountInUsd = ({
  atomic,
  funding,
  reserve,
  baseCurrencyUnit,
}: {
  atomic: bigint;
  funding: Funding;
  reserve: CollateralReserve | undefined;
  baseCurrencyUnit: bigint | undefined;
}): number | undefined => {
  const { asset } = funding;

  if (asset?.usdValue !== undefined && asset.amount > 0n) {
    return (asset.usdValue * Number(atomic)) / Number(asset.amount);
  }

  if (!reserve || baseCurrencyUnit === undefined) {
    return undefined;
  }

  return tokenAmountToUsd({
    amount: rescale(atomic, funding.decimals, reserve.decimals),
    decimals: reserve.decimals,
    priceBase: reserve.priceBase,
    baseCurrencyUnit,
  });
};

/**
 * How the funding is supplied in `snapshot`'s market (`choice`), and the
 * typed amount in dollars there.
 */
export const supplyIn = ({
  snapshot,
  funding,
  atomic,
}: {
  snapshot: MarketSnapshot | undefined;
  funding: Funding;
  atomic: bigint;
}): {
  choice: CollateralChoice | undefined;
  amountUsd: number | undefined;
} => {
  const choice = snapshot ? collateralFor(funding.symbol, snapshot) : undefined;

  const amountUsd =
    atomic > 0n
      ? amountInUsd({
          atomic,
          funding,
          reserve: choice?.reserve,
          baseCurrencyUnit: snapshot?.baseCurrencyUnit,
        })
      : 0;

  return { choice, amountUsd };
};
