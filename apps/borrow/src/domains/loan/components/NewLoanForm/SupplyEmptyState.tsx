import { Button, TokenMark } from '@aurora-is-near/ui-kit';

import { markOf } from './tokenOptions';

const LIST = new Intl.ListFormat('en', { type: 'disjunction' });

/**
 * The Supply picker's body when the connected wallet holds nothing a market
 * takes as collateral: the tokens it could hold instead, as marks and in
 * words, and a way to the Swap page to get one.
 *
 * It renders inside the picker's empty-list paragraph, so it is built from
 * phrasing elements only (spans and a button).
 */
export function SupplyEmptyState({
  symbols,
  onSwap,
}: {
  /** What the wallet could hold, such as ETH, BTC and POL; may be empty. */
  symbols: readonly string[];
  /** Opens the Swap page; no button without it. */
  onSwap?: () => void;
}) {
  const [first] = symbols;

  return (
    <span className="flex flex-col items-center gap-2 px-2 py-4 text-center">
      {symbols.length > 0 ? (
        <span aria-hidden="true" className="mb-1 flex">
          {symbols.map((symbol, index) => {
            const mark = markOf(symbol);

            return (
              <TokenMark
                key={symbol}
                bg={mark.bg}
                className={`ring-2 ring-sf${index > 0 ? ' -ml-2' : ''}`}
                fg={mark.fg}
                label={mark.label}
                size={36}
              />
            );
          })}
        </span>
      ) : null}
      <span className="block text-16 font-bold text-ink">
        Nothing to supply yet
      </span>
      <span className="block max-w-68 text-14 leading-1.4 text-mut">
        {first
          ? `Borrowing takes ${LIST.format(symbols)} as collateral. Hold some on any chain and it shows up here.`
          : 'No market takes collateral right now. Check back soon.'}
      </span>
      {onSwap && first ? (
        <Button
          className="mt-1.5 px-3.5 py-1.5 text-14"
          variant="secondary"
          onClick={onSwap}>
          Swap for {first}
        </Button>
      ) : null}
    </span>
  );
}
