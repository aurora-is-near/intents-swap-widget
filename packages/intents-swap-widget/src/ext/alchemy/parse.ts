import { isEvmChain } from '@/utils/evm/isEvmChain';
import { EVM_CHAIN_BASE_TOKENS } from '@/constants/chains';
import { getTokenBalanceKey } from '@/utils/intents/getTokenBalanceKey';
import type { Token, TokenBalances } from '@/types/token';
import { CHAINS_MAP } from './types';
import { revertAlchemyChainsMap } from './utils';
import type { AlchemyBalanceItem } from './types';

export const parse = (
  tokensList: Token[],
  fetchedBalances: AlchemyBalanceItem[],
): TokenBalances => {
  const result: Record<string, string> = {};
  const reversedChainsMap = revertAlchemyChainsMap(CHAINS_MAP);

  fetchedBalances.forEach((bal) => {
    let match: Token | undefined;
    // The chain the balance is on: a contract address alone isn't enough, as
    // the same address can be deployed on several chains (CREATE2, OFTs).
    const blockchain = reversedChainsMap[bal.network];
    const { tokenAddress } = bal;

    if (tokenAddress) {
      match = blockchain
        ? tokensList.find(
            (t) =>
              t.blockchain.toLowerCase() === blockchain.toLowerCase() &&
              t.contractAddress?.toLowerCase() === tokenAddress.toLowerCase(),
          )
        : undefined;
    } else if (blockchain) {
      match = tokensList.find(
        (t) =>
          t.contractAddress == null &&
          t.blockchain.toLowerCase() === blockchain.toLowerCase() &&
          t.symbol.toLowerCase() ===
            (isEvmChain(blockchain)
              ? (EVM_CHAIN_BASE_TOKENS[blockchain] ?? blockchain)
              : blockchain
            ).toLowerCase(),
      );
    }

    if (match) {
      const bigintStr = BigInt(bal.tokenBalance).toString();

      if (bigintStr !== '0') {
        result[getTokenBalanceKey(match)] = bigintStr;
      }
    }
  });

  return result;
};
