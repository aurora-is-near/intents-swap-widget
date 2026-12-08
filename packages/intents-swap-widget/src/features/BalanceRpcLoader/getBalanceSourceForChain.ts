import { isAlchemySupportedChain } from '@/ext/alchemy/types';
import type { ChainRpcUrls, Chains } from '@/types/chain';

export type ExternalBalanceSource = 'alchemy' | 'rpc' | 'none';

type Args = {
  alchemyApiKey?: string;
  /** The Alchemy query failed: its chains are read over RPC meanwhile. */
  alchemyFailed?: boolean;
  chain: Chains;
  rpcs: ChainRpcUrls;
};

export const getBalanceSourceForChain = ({
  alchemyApiKey,
  alchemyFailed = false,
  chain,
  rpcs,
}: Args): ExternalBalanceSource => {
  if (alchemyApiKey && !alchemyFailed && isAlchemySupportedChain(chain)) {
    return 'alchemy';
  }

  if (rpcs[chain]?.length) {
    return 'rpc';
  }

  return 'none';
};
