import { useMarketSnapshots } from '@/domains/markets/hooks/useMarketSnapshots';
import { useFundingAssets } from '@/domains/wallet/hooks/useFundingAssets';
import type { FundingAssets } from '@/domains/wallet/types';

import { toBorrowRequest } from '../model/borrowRequest';
import { collateralSymbolFor } from '../model/collateral';
import { ctaState } from '../model/ctaState';
import { pickFunding, supplyFunding, toAtomic } from '../model/funding';
import {
  balanceOf,
  borrowDecimalsOf,
  collateralOf,
  NOT_CONNECTED_FUNDING,
} from '../model/loanForm';
import { loanInMarket, loanSizeUsd } from '../model/loanInMarket';
import { selectMarket } from '../model/marketFit';
import { pairRow, providerRows } from '../model/marketRows';
import { recipientState } from '../model/recipient';
import {
  collateralMarketsOf,
  pickBorrowAsset,
  reserveAssets,
} from '../model/reserveAssets';
import {
  probeAmount,
  routeCandidates,
  routeState,
  routeSummary,
} from '../model/routes';
import { useLoanFormInputs } from '../providers/LoanFormInputsProvider';
import { useRouteChecks } from './useRouteChecks';
import type { LoanForm } from '../model/loanForm';
import type { MarketPair, MarketRow } from '../model/marketRows';
import type { RouteState } from '../model/routes';

export type { BorrowRequest } from '../model/borrowRequest';

/**
 * The routes as the call to action reads them: still checking while they
 * resolve, and while a new amount's checks replace the last answers.
 */
const ctaRouteOf = (
  { noRoute, resolved }: RouteState,
  refreshing: boolean,
): 'none' | 'ok' | 'checking' => {
  if (refreshing || !resolved) {
    return 'checking';
  }

  return noRoute ? 'none' : 'ok';
};

/**
 * The New loan form's state, and what the loan model (`../model/*`) derives
 * from it for the selected market. Funding comes from the wallet's balances
 * (1Click prices); the loan figures use the market's oracle prices (decided
 * in the plan review). Every derivation is a pure function of the model; this
 * hook only reads the inputs and wires them together.
 *
 * The inputs live in `LoanFormInputsProvider` (mounted by `BorrowSection`),
 * so they outlast a visit to My positions; what they derive (route checks,
 * figures, the call to action) is computed again when the form mounts.
 *
 * `walletFamily` is `useWallet().family`: a connected wallet of another
 * family than `evm` (Solana, NEAR, Stellar) must name an EVM recipient
 * (`recipientState`). `address` is the connected wallet's: route checks
 * name it as the refund address of their dry quotes.
 *
 * Connected with a balance picked, each market taking the collateral is
 * checked for a 1Click route from that balance (`useRouteChecks`); the
 * markets without one leave the Borrow list, the chain choice and the
 * market list, and nothing is shown as chosen until the checks answer.
 */
export const useLoanForm = ({
  connected,
  walletFamily,
  address,
}: {
  connected: boolean;
  walletFamily?: string | null;
  address?: string;
}): LoanForm => {
  const wallet = useFundingAssets();
  const { snapshots, listing } = useMarketSnapshots();

  const {
    inputs: {
      fundingId,
      collateralPick,
      amount,
      borrowSymbol,
      ltv,
      pickedProvider,
      recipientTicked,
      recipient,
    },
    setFundingId,
    setCollateralPick,
    setAmount,
    setBorrowSymbol,
    setLtv,
    setPickedProvider,
    setRecipientTicked,
    setRecipient,
  } = useLoanFormInputs();

  const fundingAssets: FundingAssets = connected
    ? wallet
    : { ...NOT_CONNECTED_FUNDING, refresh: wallet.refresh };

  const ready = snapshots.flatMap((result) =>
    result.status === 'success' ? [result.data] : [],
  );

  const marketsSettled =
    !listing && snapshots.every(({ status }) => status !== 'pending');

  // The pickers and the pair.
  const collateralAssets = reserveAssets(ready, ({ collateral }) => collateral);
  const supply = supplyFunding({
    fundingAssets,
    collateralAssets,
    marketsSettled,
  });

  const funding = pickFunding({
    connected,
    rows: supply.rows,
    fundingId,
    collateralPick,
    collateralAssets,
  });

  const collateralSymbol = collateralSymbolFor(funding.symbol, ready);
  const atomic = toAtomic(amount, funding.decimals);

  // The routes from the held balance to each market taking the collateral.
  const collateralMarkets = collateralMarketsOf(
    collateralAssets,
    collateralSymbol,
  );

  const candidates = routeCandidates(ready, funding.symbol, collateralMarkets);
  const held = connected && address ? funding.asset : undefined;
  const { statuses, refreshing } = useRouteChecks({
    origin: held,
    refundTo: address,
    amount: held ? probeAmount(atomic, held) : 0n,
    candidates,
  });

  const route = routeState({
    checked: held !== undefined,
    marketsSettled,
    candidates,
    statuses,
  });

  const { borrowAssets, asset: borrowAsset } = pickBorrowAsset({
    borrowable: reserveAssets(ready, ({ borrowable }) => borrowable),
    borrowSymbol,
    collateralSymbol,
    collateralMarkets: collateralMarkets.filter(({ id }) =>
      route.reachable.has(id),
    ),
    marketsSettled,
  });

  const pair: MarketPair = {
    collateral: collateralSymbol,
    borrow: borrowAsset?.symbol ?? borrowSymbol,
  };

  // Every market with the pair, the reachable ones, and the one the loan
  // goes to.
  const pairRows = ready.flatMap((snapshot) => pairRow(snapshot, pair) ?? []);
  const marketRows = pairRows.filter(({ market: candidate }) =>
    route.reachable.has(candidate.id),
  );

  const snapshotOf = (row: MarketRow | undefined) =>
    ready.find(({ market }) => market.id === row?.market.id);

  // The loan's size chooses each provider's chain, so it is read without
  // the chosen chain: in the first market with the pair (a 1Click price
  // when there is one, else that market's oracle).
  const loanUsd = loanSizeUsd({
    snapshot: snapshotOf(marketRows[0]),
    funding,
    atomic,
    ltv,
  });

  const providers = providerRows(marketRows, loanUsd);
  // Nothing is chosen until the routes answer: BEST waits for them, and a
  // pick is not a selection yet, since its chain may still change.
  const { selectedRow, figuresRow, disabledProviders } = selectMarket({
    providers,
    ltv,
    pickedProvider,
    marketsSettled: route.resolved,
  });

  const chosenRow = route.resolved ? selectedRow : undefined;

  // The loan in the figures' market.
  const snapshot = snapshotOf(figuresRow);
  const loan = loanInMarket({ snapshot, funding, pair, atomic, ltv });
  const { choice, borrowReserve, figures } = loan;

  const market = chosenRow?.market;
  const borrowDecimals = borrowDecimalsOf(loan, borrowAsset);

  // The recipient and the call to action.
  const to = recipientState({
    connected,
    walletFamily,
    ticked: recipientTicked,
    value: recipient,
  });

  const ctaInput = {
    connected,
    amount: atomic,
    balance: balanceOf(funding, supply.status),
    borrowAmount: figures?.borrowAmount ?? 0n,
    borrow: { symbol: pair.borrow, decimals: borrowDecimals },
    market,
    sendToOther: to.enabled,
    recipient: to.check,
  };

  const cta = ctaState({ ...ctaInput, route: ctaRouteOf(route, refreshing) });
  // The field errors ignore a new amount's route checks: the value is no
  // less invalid while they run, so the error stays (not hidden, then
  // announced again) until the value is valid.
  const settledKind = ctaState({
    ...ctaInput,
    route: ctaRouteOf(route, false),
  }).kind;

  const fieldError =
    settledKind === 'insufficientBalance' || settledKind === 'ltvTooHigh'
      ? settledKind
      : undefined;

  return {
    connected,
    fundingAssets,
    supply,
    funding,
    pickFunding: connected ? setFundingId : setCollateralPick,
    collateralAssets,
    amount,
    setAmount,
    amountUsd: loan.amountUsd,
    collateral: collateralOf(loan, { pair, collateralAssets }),
    borrowAssets,
    borrow: { symbol: pair.borrow, decimals: borrowDecimals },
    setBorrowSymbol,
    ltv,
    setLtv,
    pair,
    loanUsd,
    market,
    figuresMarket: snapshot?.market,
    liquidationLtvBps: figuresRow?.liquidationLtvBps,
    maxLtvBps: figuresRow?.maxLtvBps,
    disabledMarketIds: disabledProviders,
    route: {
      checking: held !== undefined && !route.resolved,
      noRoute: route.noRoute,
      unreachableMarketIds: route.unreachable,
      pendingMarketIds: route.pending,
      summary: routeSummary({
        resolved: route.resolved,
        selected: chosenRow,
        rows: pairRows,
        unreachable: route.unreachable,
        loanUsd,
        ltv,
        held,
        pair,
      }),
    },
    pickMarket: setPickedProvider,
    recipientEnabled: to.enabled,
    setRecipientEnabled: (enabled) => {
      if (to.required) {
        return;
      }

      setRecipientTicked(enabled);

      if (!enabled) {
        setRecipient('');
      }
    },
    recipientRequired: to.required,
    recipient,
    setRecipient,
    figures,
    liquidationPriceUsd: loan.liquidationPriceUsd,
    cta,
    fieldError,
    borrowRequest: toBorrowRequest({
      cta,
      held: funding.asset,
      market,
      choice,
      borrowReserve,
      figures,
      atomic,
      ltv,
      recipient: to.address,
      fundingAssets,
    }),
  };
};
