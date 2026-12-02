import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { Address } from 'viem';

import { formatAddress } from '@/utils/formatAddress';
import { addCollateralDialogContent } from '@/domains/addCollateral/components/AddCollateralDialog/addCollateralDialogContent';
import { AddCollateralPanel } from '@/domains/addCollateral/components/AddCollateralPanel/AddCollateralPanel';
import { addCollateralOperation } from '@/domains/addCollateral/operation';
import { chainOf } from '@/domains/loan/utils/chains';
import { ManageDialog } from '@/domains/manage/components/ManageDialog/ManageDialog';
import { useManageFlow } from '@/domains/manage/hooks/useManageFlow';
import { useRestoreManage } from '@/domains/manage/hooks/useRestoreManage';
import { useMarketSnapshots } from '@/domains/markets/hooks/useMarketSnapshots';
import { useMarketAdapters } from '@/domains/markets/providers/MarketAdaptersProvider';
import {
  AAVE_REPAY_INTENT,
  AAVE_SUPPLY_INTENT,
  AAVE_WITHDRAW_INTENT,
} from '@/domains/markets/aaveV3/config/manageActions';
import { repayDialogContent } from '@/domains/repay/components/RepayDialog/repayDialogContent';
import { RepayPanel } from '@/domains/repay/components/RepayPanel/RepayPanel';
import { repayOperation } from '@/domains/repay/operation';
import { useConnectWallet } from '@/domains/wallet/hooks/useConnectWallet';
import { useFundingAssets } from '@/domains/wallet/hooks/useFundingAssets';
import { useWallet } from '@/domains/wallet/hooks/useWallet';
import { RepaidCard } from '@/domains/withdraw/components/RepaidCard/RepaidCard';
import { withdrawDialogContent } from '@/domains/withdraw/components/WithdrawDialog/withdrawDialogContent';
import { WithdrawnCard } from '@/domains/withdraw/components/WithdrawnCard/WithdrawnCard';
import { withdrawOperation } from '@/domains/withdraw/operation';
import type { ManageRecoveryAction } from '@/domains/manage/flow/types';
import type { ManageFlow } from '@/domains/manage/hooks/useManageFlow';
import type { MarketSnapshot } from '@/domains/markets/types';

import {
  ADD_COLLATERAL_AMOUNT_ID,
  ManagePanel,
  REPAY_SLIDER_ID,
} from '../components/ManagePanel/ManagePanel';
import { resolveManageTarget } from '../model/manageTarget';
import { shownSymbol } from '../model/reserves';
import {
  markRepaid,
  markWithdrawn,
  pruneSettled,
  useSettledOperations,
} from '../stores/settledOperations';
import { reservesLabel } from '../utils/positionFormat';
import { useRefreshPositionsOnDone } from './useRefreshPositions';
import type { PanelRequests } from '../components/ManagePanel/ManagePanel';
import type { LoanPosition } from '../types';

/**
 * What My positions offers beside a loan Borrow manages, so `PositionsView`
 * stays a view: the panel (or card) beside it, whether "Repay part" works,
 * the Withdrawn card of a loan just closed, and the dialogs.
 */
export type PositionManagement = {
  /**
   * The Repay / Add collateral card beside an active loan; `undefined`
   * keeps the placeholder (not repayable here, or still loading).
   */
  panel: (
    position: LoanPosition,
    requests: PanelRequests,
  ) => ReactNode | undefined;
  /** "Loan repaid", in place of a repaid loan's card, when Borrow manages it. */
  repaidCard: (position: LoanPosition) => ReactNode | undefined;
  /** "Repay part" works for this loan. */
  canRepay: (position: LoanPosition) => boolean;
  /** The banner's "Add collateral" works for this loan. */
  canAddCollateral: (position: LoanPosition) => boolean;
  /** "Collateral withdrawn", for a loan whose collateral was withdrawn here. */
  withdrawnCard: (positionId: string | undefined) => ReactNode | undefined;
  dialogs: ReactNode;
};

const readSnapshots = (
  results: ReturnType<typeof useMarketSnapshots>['snapshots'],
): MarketSnapshot[] =>
  results.flatMap((result) =>
    result.status === 'success' ? [result.data] : [],
  );

/** A flow's dialog step, and what its buttons do. */
const dialogProps = <I, F, K extends string>(flow: ManageFlow<I, F, K>) => ({
  step: flow.dialog,
  onAction: (action: ManageRecoveryAction) => {
    void flow.act(action);
  },
  onClose: () => {
    void flow.close();
  },
  onConfirm: () => {
    void flow.confirm();
  },
});

/**
 * Repay, withdraw and Add collateral for My positions: their flows
 * (`useManageFlow`), their restore after a reload, the positions refresh
 * once one is done, and the marks that show a repay or withdraw before
 * vaults.fyi catches up.
 */
export const usePositionManagement = ({
  onSelect,
}: {
  /** Picks the loan an action starts on, so the page keeps showing it. */
  onSelect: (positionId: string) => void;
}): PositionManagement => {
  const adapters = useMarketAdapters();
  const snapshots = readSnapshots(useMarketSnapshots().snapshots);
  const { address, isConnected, family } = useWallet();
  const connectWallet = useConnectWallet();
  const funding = useFundingAssets();
  const navigate = useNavigate();
  const settled = useSettledOperations();
  const repay = useManageFlow(repayOperation);
  const withdraw = useManageFlow(withdrawOperation);
  const add = useManageFlow(addCollateralOperation);

  useRefreshPositionsOnDone(repay.state);
  useRefreshPositionsOnDone(withdraw.state);
  useRefreshPositionsOnDone(add.state);

  const idle =
    repay.state.kind === 'idle' &&
    withdraw.state.kind === 'idle' &&
    add.state.kind === 'idle';

  useRestoreManage({
    address,
    intent: AAVE_REPAY_INTENT,
    idle,
    onRestore: repay.restore,
  });
  useRestoreManage({
    address,
    intent: AAVE_WITHDRAW_INTENT,
    idle,
    onRestore: withdraw.restore,
  });
  useRestoreManage({
    address,
    intent: AAVE_SUPPLY_INTENT,
    idle,
    onRestore: add.restore,
  });

  // Done here: marked, so the loan shows repaid (or gone) at once.
  const repaidId =
    repay.state.kind === 'done' && repay.figures?.full
      ? repay.input?.position.id
      : undefined;

  useEffect(() => {
    if (repaidId) {
      markRepaid(repaidId);
    }
  }, [repaidId]);

  const withdrawnInput =
    withdraw.state.kind === 'done' ? withdraw.input : undefined;

  const ownLabel = address
    ? `your wallet ${formatAddress(address)}`
    : 'your wallet';

  const recipientLabelOf = (recipient: string) =>
    recipient.toLowerCase() === address?.toLowerCase()
      ? ownLabel
      : formatAddress(recipient);

  useEffect(() => {
    if (withdrawnInput) {
      markWithdrawn(withdrawnInput.position.id, {
        amountLabel: reservesLabel(withdrawnInput.position.collateral).amount,
        recipientLabel: recipientLabelOf(withdrawnInput.recipient),
      });
    }
    // Once per withdraw done.
  }, [withdrawnInput]);

  const targetOf = (position: LoanPosition) =>
    resolveManageTarget(position, snapshots, adapters);

  const repayTarget = (position: LoanPosition) => {
    const target = targetOf(position);

    return target?.debt &&
      target.adapter.repayRecipe &&
      target.adapter.readUserPosition
      ? { ...target, debt: target.debt }
      : undefined;
  };

  const addTarget = (position: LoanPosition) => {
    const target =
      position.status === 'repaid' ? undefined : targetOf(position);

    return target?.suppliable && target.adapter.supplyRecipe
      ? target
      : undefined;
  };

  const repaidCard = (position: LoanPosition) => {
    const target =
      position.status === 'repaid' ? targetOf(position) : undefined;

    if (!target) {
      return undefined;
    }

    const { adapter, market, collateral, debtAssets } = target;

    return (
      <RepaidCard
        key={position.id}
        busy={withdraw.busy && withdraw.input?.position.id === position.id}
        canWithdraw={Boolean(
          adapter.withdrawRecipe && adapter.readUserPosition,
        )}
        connected={isConnected}
        position={position}
        walletFamily={family}
        onConnect={connectWallet}
        onWithdraw={(recipient) => {
          const to =
            recipient ??
            (family === 'evm' ? (address as Address | undefined) : undefined);

          if (!to) {
            return;
          }

          onSelect(position.id);
          void withdraw.start({
            adapter,
            market,
            collateral,
            debtAssets,
            position,
            recipient: to,
          });
        }}
      />
    );
  };

  const panel = (position: LoanPosition, requests: PanelRequests) => {
    const repayable =
      position.status === 'repaid' ? undefined : repayTarget(position);

    if (!repayable) {
      return undefined;
    }

    const addable = addTarget(position);

    return (
      <ManagePanel
        key={position.id}
        addCollateral={
          addable ? (
            <AddCollateralPanel
              key={position.id}
              address={address}
              busy={add.busy && add.input?.position.id === position.id}
              amountId={ADD_COLLATERAL_AMOUNT_ID}
              collateral={addable.collateral}
              connected={isConnected}
              position={position}
              rows={funding.rows}
              onAdd={(origin, amount) => {
                onSelect(position.id);
                void add.start({
                  adapter: addable.adapter,
                  market: addable.market,
                  collateral: addable.collateral,
                  position,
                  origin,
                  amount,
                  fundingRows:
                    funding.status === 'ready' ? funding.rows : undefined,
                });
              }}
              onConnect={connectWallet}
            />
          ) : undefined
        }
        repay={
          <RepayPanel
            key={position.id}
            address={address}
            borrow={repayable.debt}
            busy={repay.busy && repay.input?.position.id === position.id}
            connected={isConnected}
            position={position}
            rows={funding.rows}
            sliderId={REPAY_SLIDER_ID}
            onConnect={connectWallet}
            onRepay={(origin, pct) => {
              onSelect(position.id);
              void repay.start({
                adapter: repayable.adapter,
                market: repayable.market,
                borrow: repayable.debt,
                position,
                origin,
                pct,
                fundingRows:
                  funding.status === 'ready' ? funding.rows : undefined,
              });
            }}
          />
        }
        requests={requests}
      />
    );
  };

  const withdrawnCard = (positionId: string | undefined) => {
    const mark =
      positionId === undefined ? undefined : settled.withdrawn[positionId];

    return positionId && mark ? (
      <WithdrawnCard
        amountLabel={mark.amountLabel}
        recipientLabel={mark.recipientLabel}
        onNewLoan={() => {
          pruneSettled({ repaid: [], withdrawn: [positionId] });
          void navigate({ to: '/', resetScroll: false });
        }}
      />
    ) : undefined;
  };

  const repayInput = repay.input;
  const withdrawInput = withdraw.input;
  const addInput = add.input;

  const dialogs = (
    <>
      <ManageDialog
        content={repayDialogContent(repay.figures, {
          paySymbol: repayInput?.origin.symbol ?? 'your token',
          debtSymbol: repayInput
            ? shownSymbol(repayInput.position.debt, repayInput.borrow)
            : 'the debt',
          marketName: repayInput?.position.marketName ?? 'the market',
          chainName: repayInput
            ? chainOf(repayInput.origin.chain).name
            : 'the origin chain',
        })}
        {...dialogProps(repay)}
      />
      <ManageDialog
        content={withdrawDialogContent(withdraw.figures, {
          amountLabel: withdrawInput
            ? reservesLabel(withdrawInput.position.collateral).amount
            : 'your collateral',
          marketName: withdrawInput?.position.marketName ?? 'the market',
          chainName: withdrawInput?.position.chainLabel ?? 'its chain',
          // One restored after a reload may go to any address.
          recipientLabel: withdrawInput
            ? recipientLabelOf(withdrawInput.recipient)
            : 'the recipient',
        })}
        {...dialogProps(withdraw)}
      />
      <ManageDialog
        content={addCollateralDialogContent(add.figures, {
          paySymbol: addInput?.origin.symbol ?? 'your token',
          collateralSymbol: addInput
            ? shownSymbol(addInput.position.collateral, addInput.collateral)
            : 'collateral',
          marketName: addInput?.position.marketName ?? 'the market',
          chainName: addInput
            ? chainOf(addInput.origin.chain).name
            : 'the origin chain',
        })}
        {...dialogProps(add)}
      />
    </>
  );

  return {
    panel,
    repaidCard,
    canRepay: (position) => repayTarget(position) !== undefined,
    // The tab sits in the panel, shown only beside a repayable loan.
    canAddCollateral: (position) =>
      repayTarget(position) !== undefined && addTarget(position) !== undefined,
    withdrawnCard,
    dialogs,
  };
};
