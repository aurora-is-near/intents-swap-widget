import { useCallback, useEffect, useMemo } from 'react';

import { useUnsafeSnapshot } from '@/machine/snap';
import { useWalletBalance } from '@/hooks/useWalletBalance';
import { isStellarAddress } from '@/utils/chains/isStellarAddress';
import { getTokenBalanceKey } from '@/utils/intents/getTokenBalanceKey';
import { getStellarWalletBalances } from '@/utils/stellar/getStellarWalletBalances';
import type { ChainRpcUrls } from '@/types/chain';
import type { Token, TokenBalances } from '@/types/token';
import { useConfig } from '../../config';
import { useSupportedChains } from '../../hooks/useSupportedChains';
import { useAllTokens } from '../../hooks/useAllTokens';
import { TokenBalanceLoader } from './TokenBalanceLoader';
import { getBalanceSourceForChain } from './getBalanceSourceForChain';
import { useAlchemyFailed } from '../../ext/alchemy/status';

type Props = {
  rpcs: ChainRpcUrls;
};

const tokensBalancePriority: Record<string, string[]>[] = [
  { eth: ['ETH', 'USDT', 'USDC', 'AURORA'] },
  { near: ['USDT', 'USDC', 'AURORA'] },
  { arb: ['ARB', 'ETH', 'USDT', 'USDC'] },
  { btc: ['BTC'] },
];

const sortTokensByPriority = (tokens: ReadonlyArray<Token>) => {
  return [...tokens].sort((a, b) => {
    const aChainIndex = tokensBalancePriority.findIndex(
      (p) => Object.keys(p)[0] === a.blockchain,
    );

    const bChainIndex = tokensBalancePriority.findIndex(
      (p) => Object.keys(p)[0] === b.blockchain,
    );

    if (aChainIndex !== bChainIndex) {
      if (aChainIndex === -1) {
        return 1;
      }

      if (bChainIndex === -1) {
        return -1;
      }

      return aChainIndex - bChainIndex;
    }

    const chainPriority =
      tokensBalancePriority[aChainIndex]?.[a.blockchain] ?? [];

    const aPriority = chainPriority.indexOf(a.symbol);
    const bPriority = chainPriority.indexOf(b.symbol);

    if (aPriority === -1 && bPriority === -1) {
      return 0;
    }

    if (aPriority === -1) {
      return 1;
    }

    if (bPriority === -1) {
      return -1;
    }

    return aPriority - bPriority;
  });
};

export const BalanceRpcLoader = ({ rpcs }: Props) => {
  const { alchemyApiKey, connectedWallets, providers, plugins } = useConfig();
  const { tokens } = useAllTokens();
  const { supportedChains } = useSupportedChains();
  const { ctx } = useUnsafeSnapshot();
  const { setWalletBalance } = useWalletBalance(connectedWallets);
  const sortedTokens = useMemo(() => sortTokensByPriority(tokens), [tokens]);
  const alchemyFailed = useAlchemyFailed(connectedWallets);

  useEffect(() => {
    const stellarProvider = providers?.stellar;
    const stellarPlugin = plugins?.stellar;

    if (
      ctx.walletAddress &&
      supportedChains.includes('stellar') &&
      isStellarAddress(ctx.walletAddress) &&
      stellarProvider &&
      stellarPlugin
    ) {
      void getStellarWalletBalances(stellarProvider, stellarPlugin).then(
        (balances) => {
          setWalletBalance(connectedWallets, balances);
        },
      );
    }
  }, [
    supportedChains,
    ctx.walletAddress,
    connectedWallets,
    providers,
    plugins,
  ]);

  const onBalancesLoaded = useCallback(
    (balance: TokenBalances) => {
      setWalletBalance(connectedWallets, balance);
    },
    [connectedWallets, setWalletBalance],
  );

  return sortedTokens.map((tkn) => {
    if (supportedChains.includes(tkn.blockchain)) {
      const balanceSource = getBalanceSourceForChain({
        alchemyApiKey,
        alchemyFailed,
        chain: tkn.blockchain,
        rpcs,
      });

      if (balanceSource === 'alchemy') {
        return null;
      }

      if (balanceSource === 'none') {
        return (
          <TokenBalanceLoader.Zero
            token={tkn}
            key={getTokenBalanceKey(tkn)}
            onBalancesLoaded={onBalancesLoaded}
          />
        );
      }

      return (
        <TokenBalanceLoader
          alchemyFailed={alchemyFailed}
          rpcs={rpcs}
          token={tkn}
          connectedWallets={connectedWallets}
          key={getTokenBalanceKey(tkn)}
          onBalancesLoaded={onBalancesLoaded}
        />
      );
    }

    return (
      <TokenBalanceLoader.Zero
        token={tkn}
        key={getTokenBalanceKey(tkn)}
        onBalancesLoaded={onBalancesLoaded}
      />
    );
  });
};
