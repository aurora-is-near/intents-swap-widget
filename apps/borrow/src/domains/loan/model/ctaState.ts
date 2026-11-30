import type { RecipientCheck } from './recipient';

/**
 * The New loan form's call to action (Web-Borrow.dc.html line 1578), one
 * state at a time. `ready` carries what its label needs: "Borrow 1,234 USDC
 * on Aave". `ready` starts the borrow flow (`LoanCta`'s `onBorrow`).
 */
export type CtaState =
  | { kind: 'connect' }
  | { kind: 'noRoute' }
  | { kind: 'enterAmount' }
  | { kind: 'insufficientBalance' }
  | { kind: 'findingMarket' }
  | { kind: 'ltvTooHigh' }
  | { kind: 'enterRecipient' }
  | {
      kind: 'ready';
      /** In borrow-token units. */
      borrowAmount: bigint;
      decimals: number;
      symbol: string;
      marketName: string;
    };

export type CtaInput = {
  connected: boolean;
  /** The collateral amount entered, in token units; `0n` when blank. */
  amount: bigint;
  /**
   * The funding asset's wallet balance, in the same units; `undefined` while
   * the balances have not been read (loading or failed), when the balance
   * check is skipped rather than taking the unread balance for zero.
   */
  balance: bigint | undefined;
  /** The borrow amount `loanFigures` gives, in borrow-token units. */
  borrowAmount: bigint;
  borrow: { symbol: string; decimals: number };
  /** The selection `marketFit` gives; `undefined` when no market fits. */
  market: { name: string } | undefined;
  /**
   * The routes to the markets (`routeState`): still being found, none from
   * the held balance, or resolved.
   */
  route: 'checking' | 'none' | 'ok';
  /**
   * The funds go to another wallet: the box is ticked, or the connected
   * wallet is not EVM and can't receive on the market's chain
   * (`recipientState().enabled`).
   */
  sendToOther: boolean;
  recipient: RecipientCheck;
};

/**
 * The first state that applies, in this order: connect, no route, finding
 * a market (routes still checked), enter an amount, insufficient balance,
 * LTV too high, enter a recipient, ready. An amount
 * that borrows nothing (LTV 0, or too small to make one unit) asks for an
 * amount. An unread balance is not called insufficient. Funds sent to
 * another wallet with an empty or invalid address ask for one; the field
 * itself says which.
 */
export const ctaState = ({
  connected,
  amount,
  balance,
  borrowAmount,
  borrow,
  market,
  route,
  sendToOther,
  recipient,
}: CtaInput): CtaState => {
  if (!connected) {
    return { kind: 'connect' };
  }

  if (route === 'none') {
    return { kind: 'noRoute' };
  }

  // No market, and so no figures, until the routes answer.
  if (route === 'checking') {
    return { kind: 'findingMarket' };
  }

  if (amount <= 0n || borrowAmount <= 0n) {
    return { kind: 'enterAmount' };
  }

  if (balance !== undefined && amount > balance) {
    return { kind: 'insufficientBalance' };
  }

  if (!market) {
    return { kind: 'ltvTooHigh' };
  }

  if (sendToOther && recipient.status !== 'valid') {
    return { kind: 'enterRecipient' };
  }

  return {
    kind: 'ready',
    borrowAmount,
    decimals: borrow.decimals,
    symbol: borrow.symbol,
    marketName: market.name,
  };
};
