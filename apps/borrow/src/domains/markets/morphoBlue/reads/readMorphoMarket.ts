import type { Address, ContractFunctionParameters, PublicClient } from 'viem';

import { bigintAt } from '@/utils/bigintAt';
import { tupleAt } from '@/utils/tupleAt';

import { marketParamsOf } from '../config/registry';
import { accrueInterest, currentBorrowRate } from './math';
import type { MorphoMarket } from '../config/registry';
import type { MarketTotals } from './math';

const MORPHO_ABI = [
  {
    type: 'function',
    name: 'market',
    stateMutability: 'view',
    inputs: [{ name: 'id', type: 'bytes32' }],
    outputs: [
      { name: 'totalSupplyAssets', type: 'uint128' },
      { name: 'totalSupplyShares', type: 'uint128' },
      { name: 'totalBorrowAssets', type: 'uint128' },
      { name: 'totalBorrowShares', type: 'uint128' },
      { name: 'lastUpdate', type: 'uint128' },
      { name: 'fee', type: 'uint128' },
    ],
  },
  {
    type: 'function',
    name: 'position',
    stateMutability: 'view',
    inputs: [
      { name: 'id', type: 'bytes32' },
      { name: 'user', type: 'address' },
    ],
    outputs: [
      { name: 'supplyShares', type: 'uint256' },
      { name: 'borrowShares', type: 'uint128' },
      { name: 'collateral', type: 'uint128' },
    ],
  },
] as const;

const MARKET_PARAMS = {
  name: 'marketParams',
  type: 'tuple',
  components: [
    { name: 'loanToken', type: 'address' },
    { name: 'collateralToken', type: 'address' },
    { name: 'oracle', type: 'address' },
    { name: 'irm', type: 'address' },
    { name: 'lltv', type: 'uint256' },
  ],
} as const;

const IRM_ABI = [
  {
    type: 'function',
    name: 'rateAtTarget',
    stateMutability: 'view',
    inputs: [{ name: 'id', type: 'bytes32' }],
    outputs: [{ name: '', type: 'int256' }],
  },
  {
    type: 'function',
    name: 'borrowRateView',
    stateMutability: 'view',
    inputs: [
      MARKET_PARAMS,
      {
        name: 'market',
        type: 'tuple',
        components: MORPHO_ABI[0].outputs,
      },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const;

const ORACLE_ABI = [
  {
    type: 'function',
    name: 'price',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const;

/**
 * The client calls the read needs; a viem `PublicClient` (such as
 * `getClient(chainId)`) is one. The multicall is typed by what this file
 * sends, since its contracts are built at run time.
 */
export type MorphoReadClient = Pick<
  PublicClient,
  'getBlockNumber' | 'getBlock'
> & {
  multicall(parameters: {
    blockNumber: bigint;
    allowFailure: false;
    contracts: readonly ContractFunctionParameters[];
  }): Promise<readonly unknown[]>;
};

/** An account's position in the market. */
export type MorphoPosition = { borrowShares: bigint; collateral: bigint };

/** One market's state at one block. */
export type MorphoMarketState = {
  blockNumber: bigint;
  /** Interest accrued to the block's timestamp. */
  totals: MarketTotals;
  /**
   * Per second, WAD-scaled: the average since the market's last interaction
   * (`borrowRateView`), which `totals` were accrued by.
   */
  borrowRate: bigint;
  /** Per second, WAD-scaled: the rate a loan opened now starts at. */
  currentBorrowRate: bigint;
  /**
   * The oracle's price of one atomic collateral unit in atomic loan units,
   * scaled by 1e36: what Morpho liquidates on.
   */
  price: bigint;
  /** `owner`'s position, when one was asked for. */
  position?: MorphoPosition;
};

const missing = (market: MorphoMarket, what: string) =>
  new Error(`Morpho ${market.chainLabel} ${market.slug}: missing ${what}`);

/**
 * The market's totals, oracle price and borrow rate, and `owner`'s position
 * when given, all at one block (head − 1, as the Aave reads pin theirs).
 * Two multicalls, since the rate model is asked with the market's totals:
 * `allowFailure: false`, and a missing value throws, naming the market.
 */
export const readMorphoMarket = async (
  client: MorphoReadClient,
  market: MorphoMarket,
  owner?: Address,
): Promise<MorphoMarketState> => {
  const head = await client.getBlockNumber();
  const blockNumber = head > 0n ? head - 1n : head;
  const fail = (what: string) => () => missing(market, what);

  const [reads, block] = await Promise.all([
    client.multicall({
      blockNumber,
      allowFailure: false,
      contracts: [
        {
          address: market.morpho,
          abi: MORPHO_ABI,
          functionName: 'market',
          args: [market.id],
        },
        { address: market.oracle, abi: ORACLE_ABI, functionName: 'price' },
        {
          address: market.irm,
          abi: IRM_ABI,
          functionName: 'rateAtTarget',
          args: [market.id],
        },
        ...(owner
          ? [
              {
                address: market.morpho,
                abi: MORPHO_ABI,
                functionName: 'position',
                args: [market.id, owner],
              } as const,
            ]
          : []),
      ],
    }),
    client.getBlock({ blockNumber }),
  ]);

  const stored = tupleAt(reads, 0, fail('market'));
  const at = (index: number, field: string) =>
    bigintAt(stored, index, fail(`market.${field}`));

  const totals: MarketTotals = {
    totalSupplyAssets: at(0, 'totalSupplyAssets'),
    totalSupplyShares: at(1, 'totalSupplyShares'),
    totalBorrowAssets: at(2, 'totalBorrowAssets'),
    totalBorrowShares: at(3, 'totalBorrowShares'),
    lastUpdate: at(4, 'lastUpdate'),
  };

  const [rate] = await client.multicall({
    blockNumber,
    allowFailure: false,
    contracts: [
      {
        address: market.irm,
        abi: IRM_ABI,
        functionName: 'borrowRateView',
        args: [
          marketParamsOf(market),
          {
            ...totals,
            fee: at(5, 'fee'),
          },
        ],
      },
    ],
  });

  if (typeof rate !== 'bigint') {
    throw fail('borrowRateView')();
  }

  const positionRead = owner ? tupleAt(reads, 3, fail('position')) : undefined;

  return {
    blockNumber,
    totals: accrueInterest(totals, rate, block.timestamp),
    borrowRate: rate,
    currentBorrowRate: currentBorrowRate(
      totals,
      bigintAt(reads, 2, fail('rateAtTarget')),
      block.timestamp,
    ),
    price: bigintAt(reads, 1, fail('oracle price')),
    ...(positionRead && {
      position: {
        borrowShares: bigintAt(positionRead, 1, fail('position.borrowShares')),
        collateral: bigintAt(positionRead, 2, fail('position.collateral')),
      },
    }),
  };
};
