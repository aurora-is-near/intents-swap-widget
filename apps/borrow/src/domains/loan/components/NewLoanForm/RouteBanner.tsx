import { Banner, cn, TokenMark } from '@aurora-is-near/ui-kit';
import { useId, useState } from 'react';

import { formatApr } from '@/domains/markets/utils/format';

import { chainOf } from '../../utils/chains';
import { markOf } from './tokenOptions';
import type { LoanForm } from '../../model/loanForm';
import type { PoolStatus, RouteSummary } from '../../model/routes';

/** A token's mark and symbol. */
function Token({ symbol }: { symbol: string }) {
  const mark = markOf(symbol);

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <TokenMark
        aria-hidden="true"
        bg={mark.bg}
        className="shrink-0 text-10"
        fg={mark.fg}
        label={mark.label}
        size={22}
        src={mark.src}
      />
      <span className="truncate text-14 font-bold">{symbol}</span>
    </span>
  );
}

/** A chain's icon, or its colour dot when it has none. */
function ChainIcon({ chain }: { chain: string }) {
  const { icon, color } = chainOf(chain);

  return icon ? (
    <img alt="" className="size-3.5 shrink-0 rounded-full" src={icon} />
  ) : (
    <span
      aria-hidden="true"
      className="size-1.75 shrink-0 rounded-full"
      style={{ background: color }}
    />
  );
}

/** The kit's down chevron (`.pick`, line 222): 14px, stroke 2. */
function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={cn(
        'size-3.5 shrink-0 text-mut transition-transform',
        open && 'rotate-180',
      )}
      viewBox="0 0 14 14">
      <path
        d="M3 5 L7 9 L11 5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
      />
    </svg>
  );
}

/**
 * How each compared pool is tagged. The chosen pool's tag is the "Best
 * deal" badge when it is one (`RouteSummary.best`), else "Selected".
 */
const STATUS: Record<
  Exclude<PoolStatus, 'chosen'>,
  { label: string; tone: 'mut' | 'neg' }
> = {
  higherRate: { label: 'Higher rate', tone: 'mut' },
  lowerRate: { label: 'Lower rate', tone: 'mut' },
  noRoute: { label: 'No route', tone: 'neg' },
  lowLiquidity: { label: 'Low liquidity', tone: 'neg' },
  ltvTooHigh: { label: 'LTV too high', tone: 'neg' },
};

/** The lime "Best deal" pill, as the CTA's market chip (line 372). */
function BestDealBadge() {
  return (
    <span className="shrink-0 rounded-7 bg-accent px-2 py-px text-11 font-semibold text-onlime">
      Best deal
    </span>
  );
}

/** One pool the loan was compared on: its chain and provider, rate and tag. */
function PoolRow({
  pool,
  best,
}: {
  pool: RouteSummary['pools'][number];
  /** The chosen pool is the best deal (`RouteSummary.best`). */
  best: boolean;
}) {
  const { label, tone } =
    pool.status === 'chosen'
      ? { label: 'Selected', tone: 'mut' }
      : STATUS[pool.status];

  return (
    // A row of the list's grid (icon, name, rate, tag): the rates line up,
    // and the tag column is as wide as its widest tag, so that one ends at
    // the container's padding.
    <li className="col-span-4 grid grid-cols-subgrid items-center py-1.5 text-13">
      <ChainIcon chain={pool.chain} />
      <span className="min-w-0 truncate">
        {pool.providerName} · {pool.chainLabel}
      </span>
      <span
        className={cn(
          'shrink-0 tabular-nums',
          pool.status === 'chosen' ? 'font-bold' : 'text-mut',
        )}>
        {formatApr(pool.apr)}
      </span>
      {/* Each tag starts just after its rate. */}
      <span className="flex">
        {pool.status === 'chosen' && best ? (
          <BestDealBadge />
        ) : (
          <span
            className={cn(
              'text-12',
              tone === 'neg' ? 'text-neg' : 'text-mut2',
            )}>
            {label}
          </span>
        )}
      </span>
    </li>
  );
}

/**
 * The chosen route: what is supplied and borrowed, the chosen pool's rate
 * (tagged "Best deal" when it is one), and the pool's chain. Collapsed by default; expanded,
 * every pool the loan was compared on, with why each other one lost.
 */
function RouteSummaryCard({ summary }: { summary: RouteSummary }) {
  const [open, setOpen] = useState(false);
  const poolsId = useId();

  return (
    <section aria-label="Chosen route" className="mt-3 rounded-14 bg-sf2">
      <button
        aria-controls={poolsId}
        aria-expanded={open}
        className="box-border flex w-full cursor-pointer flex-col gap-1 rounded-14 border-0 bg-transparent px-3 py-2.5 text-left font-sans text-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink focus-visible:outline-solid"
        type="button"
        onClick={() => setOpen((current) => !current)}>
        <span className="flex w-full items-center gap-2">
          <Token symbol={summary.originSymbol} />
          <span aria-hidden="true" className="shrink-0 text-mut">
            →
          </span>
          <span className="sr-only">to</span>
          <Token symbol={summary.borrowSymbol} />
          <span className="ml-auto flex shrink-0 items-center gap-2">
            {summary.best ? <BestDealBadge /> : null}
            <span className="text-14 font-bold tabular-nums">
              {formatApr(summary.apr)} APR
            </span>
            <Chevron open={open} />
          </span>
        </span>
        <span className="flex items-center gap-1 text-12 text-mut2">
          Pool on <ChainIcon chain={summary.chain} /> {summary.chainLabel}{' '}
          network
        </span>
      </button>
      {/* Always rendered, so the toggle's `aria-controls` names an element;
          hidden while collapsed. */}
      <ul
        aria-label="Compared pools"
        className={cn(
          'm-0 list-none grid-cols-[auto_minmax(0,1fr)_auto_auto] gap-x-2 border-0 border-t border-solid border-bd px-3 py-1.5',
          open ? 'grid' : 'hidden',
        )}
        hidden={!open}
        id={poolsId}>
        {summary.pools.map((pool) => (
          <PoolRow key={pool.marketId} best={summary.best} pool={pool} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Under the Borrow inputs: the route the loan takes once the 1Click route
 * checks answer and the lowest rate among the reachable pools is chosen
 * (`form.route.summary`); "Checking routes…" while they are out; a warning
 * when the held balance can reach no pool. Not connected, the route is the
 * market's alone, from the collateral.
 */
export function RouteBanner({ form }: { form: LoanForm }) {
  const { route, funding } = form;

  if (route.noRoute) {
    const chain = funding.asset ? chainOf(funding.asset.chain).name : undefined;

    return (
      <Banner className="mt-3" title="No route right now" tone="warning">
        <p className="m-0">
          1Click can’t bring {funding.symbol}
          {chain ? ` on ${chain}` : ''} to a lending market at the moment. Try
          another asset, or try again later.
        </p>
      </Banner>
    );
  }

  if (route.checking) {
    return (
      <p className="m-0 mt-3 text-12 text-mut2" role="status">
        Checking routes…
      </p>
    );
  }

  return route.summary ? <RouteSummaryCard summary={route.summary} /> : null;
}
