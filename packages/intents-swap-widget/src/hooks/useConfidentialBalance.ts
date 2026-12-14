import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { logger } from '@/logger';
import { getTokenBalanceKey } from '@/utils/intents/getTokenBalanceKey';
import type { TokenBalances } from '@/types/token';

import { useConfidentialSession } from './useConfidentialSession';

export const CONFIDENTIAL_BALANCES_QUERY_KEY = 'confidentialBalances';

const EMPTY: TokenBalances = {};

/**
 * The user's Confidential Intents balances, keyed by `getTokenBalanceKey`.
 * Empty until they have signed in (`useConfidentialSession().authorize`).
 */
export const useConfidentialBalance = () => {
  const { session, isAuthorized, intentsAccountId } = useConfidentialSession();

  const query = useQuery<TokenBalances>({
    enabled: !!session && isAuthorized,
    queryKey: [CONFIDENTIAL_BALANCES_QUERY_KEY, intentsAccountId],
    queryFn: async () => {
      if (!session) {
        return {};
      }

      const { balances } = await session.getConfidentialBalances();

      return Object.fromEntries(
        balances
          .filter(({ available }) => /^\d+$/.test(available))
          .map(({ tokenId, available }) => [
            getTokenBalanceKey({
              assetId: tokenId,
              blockchain: 'near',
              isIntent: true,
              isConfidential: true,
            }),
            available,
          ]),
      );
    },
  });

  useEffect(() => {
    if (query.error) {
      logger.error('Unable to load confidential balances:', query.error);
    }
  }, [query.error]);

  const confidentialBalances = useMemo(
    () => (isAuthorized && query.data ? query.data : EMPTY),
    [isAuthorized, query.data],
  );

  return { ...query, confidentialBalances };
};
