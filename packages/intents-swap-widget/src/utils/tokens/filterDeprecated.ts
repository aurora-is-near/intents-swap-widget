import type { Token, TokenBalances } from '@/types/token';
import { getTokenBalanceKey } from '../intents/getTokenBalanceKey';

const isDeprecated = (token: Pick<Token, 'name' | 'symbol'>) =>
  /deprecated/i.test(token.name) || /deprecated/i.test(token.symbol);

/**
 * Hides tokens marked as deprecated (e.g. "USDC(DEPRECATED)"), unless the
 * user still holds a balance in one, so it can be swapped out.
 */
export const createFilterDeprecated =
  (balances: TokenBalances) => (token: Token) => {
    if (!isDeprecated(token)) {
      return true;
    }

    const balance = balances[getTokenBalanceKey(token)];

    return !!balance && balance !== '0';
  };
