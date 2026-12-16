import { createTokenSorter } from '@/utils/tokens/sort';
import { createFilterByIntents } from '@/utils/tokens/filterByIntents';
import { createFilterDeprecated } from '@/utils/tokens/filterDeprecated';
import { createFilterBySearch } from '@/utils/tokens/filterBySearchString';
import { createFilterBySelectedChain } from '@/utils/tokens/filterBySelectedChain';
import type { Chains, ChainsFilter, TokenListChain } from '@/types/chain';
import type { PriorityAssets } from '@/types/config';
import { useChains } from './useChains';
import { useTokens } from './useTokens';
import { useMergedBalance } from './useMergedBalance';
import { useIntentsBalance } from './useIntentsBalance';
import { useTokensIntentsUnique } from './useTokensIntentsUnique';
import { useTokenVolumeStats } from './useTokenVolumeStats';
import { isAllowedChain } from '../utils/chains/isAllowedChain';
import { useConfig } from '../config';

export type TokensFilterOptions = {
  variant: 'source' | 'target';
  search: string;
  selectedChain: TokenListChain;
  chainsFilter: ChainsFilter;
  supportedChains: ReadonlyArray<Chains>;
  priorityAssets: PriorityAssets;
};

// TODO: memoize
export const useTokensFiltered = ({
  variant,
  search,
  selectedChain,
  chainsFilter,
  supportedChains,
  priorityAssets,
}: TokensFilterOptions) => {
  const chains = useChains(variant);
  const { tokens } = useTokens({ variant });
  const { mergedBalance } = useMergedBalance();
  const { intentBalances } = useIntentsBalance();
  const { uniqueIntentsTokens } = useTokensIntentsUnique();
  const { volumeRank } = useTokenVolumeStats();
  const {
    allowedChainsList,
    allowedSourceChainsList,
    allowedTargetChainsList,
  } = useConfig();

  const sorter = createTokenSorter(
    mergedBalance,
    supportedChains,
    volumeRank,
    search,
    priorityAssets,
  );

  // Confidential Intents holds the same assets as NEAR Intents, so each
  // intents token has a confidential counterpart, listed under its network.
  const listedTokens =
    selectedChain === 'confidential'
      ? tokens
          .filter((token) => token.isIntent)
          .map((token) => ({ ...token, isConfidential: true }))
      : tokens;

  const filteredTokens = listedTokens
    .filter(createFilterDeprecated(mergedBalance))
    .filter(createFilterBySearch({ search, chains }))
    .filter(
      createFilterBySelectedChain({
        search,
        selectedChain,
        chainsFilter,
        supportedChains,
        intentBalances,
        walletBalances: mergedBalance,
        uniqueIntentTokenIds: uniqueIntentsTokens.map((t) => t.assetId),
      }),
    )
    // Intents tokens are the virtual NEAR Intents account layer, not an external
    // settlement network, so they must not be gated on their underlying
    // `blockchain` being in `allowedChainsList` — otherwise deselecting e.g. the
    // Near network in the configurator hides held Intents balances. Intents-specific
    // gating lives in `createFilterBySelectedChain` (chainsFilter.intents /
    // selectedChain).
    .filter(
      (token) =>
        token.isIntent ||
        isAllowedChain({
          chainId: token.blockchain,
          variant,
          allowedChainsList,
          allowedSourceChainsList,
          allowedTargetChainsList,
        }),
    );

  return {
    all: filteredTokens.sort(sorter),
    intents: filteredTokens
      .filter(createFilterByIntents({ isIntent: true }))
      .sort(sorter),
    wallet: filteredTokens
      .filter(createFilterByIntents({ isIntent: false }))
      .sort(sorter),
  };
};
