import type { Address } from 'viem';

import { bigintAt } from '@/utils/bigintAt';
import { tupleAt } from '@/utils/tupleAt';

import { DATA_PROVIDER_ABI } from '../reserves/constants';
import { missing } from '../reserves/utils/missing';
import type { MarketUserPosition } from '../../types';
import type { AaveMarket } from '../config/registry';
import type { AaveReadClient } from '../reserves';

/**
 * What `user` holds in `assets` on `market`: the aToken balance (supplied)
 * and the variable debt, both accrued to one block (head − 1), as
 * `readAaveReserves` pins its reads. One multicall of the data provider's
 * `getUserReserveData`, `allowFailure: false`; a missing value throws, naming
 * the reserve.
 *
 * My positions lists loans from this read (`usePositions`); a repay or
 * withdraw reads it again when it starts, never sizing from the list.
 */
export const readAaveUserPosition = async (
  client: AaveReadClient,
  market: AaveMarket,
  user: Address,
  assets: readonly Address[],
): Promise<MarketUserPosition> => {
  const head = await client.getBlockNumber();
  const blockNumber = head > 0n ? head - 1n : head;

  const reads = await client.multicall({
    blockNumber,
    allowFailure: false,
    contracts: assets.map((asset) => ({
      address: market.dataProvider,
      abi: DATA_PROVIDER_ABI,
      functionName: 'getUserReserveData',
      args: [asset, user],
    })),
  });

  return {
    blockNumber,
    reserves: assets.map((asset, index) => {
      const fail = (field: string) => () =>
        missing(market, `${field} of ${user} for reserve ${asset}`);

      const data = tupleAt(reads, index, fail('getUserReserveData'));

      return {
        asset,
        supplied: bigintAt(data, 0, fail('currentATokenBalance')),
        variableDebt: bigintAt(data, 2, fail('currentVariableDebt')),
      };
    }),
  };
};
