import { Button, Card, Checkbox, TextField } from '@aurora-is-near/ui-kit';
import { useState } from 'react';
import type { Address } from 'viem';

import { recipientState } from '@/domains/loan/model/recipient';
import {
  formatUsdCents,
  reservesLabel,
} from '@/domains/positions/utils/positionFormat';
import { DoneMark } from '@/domains/borrow/components/DoneMark/DoneMark';
import type { LoanPosition } from '@/domains/positions/types';

/*
 * "Loan repaid" (Web-Repaid.dc.html lines 489–507, `posRepaid`): the
 * collateral left in the market, an optional other recipient, and Withdraw.
 * The Mob-Repaid artboard has the same markup.
 */

export type RepaidCardProps = {
  position: LoanPosition;
  connected: boolean;
  /** The connected wallet's family: a non-EVM wallet must name a recipient. */
  walletFamily: string | null | undefined;
  /** The withdraw is being read before its dialog opens. */
  busy: boolean;
  /** Read-only when the market can't withdraw here (no pinned action). */
  canWithdraw: boolean;
  onConnect: () => void;
  /** `recipient` is `undefined` for the connected wallet itself. */
  onWithdraw: (recipient: Address | undefined) => void;
};

export function RepaidCard({
  position,
  connected,
  walletFamily,
  busy,
  canWithdraw,
  onConnect,
  onWithdraw,
}: RepaidCardProps) {
  const [ticked, setTicked] = useState(false);
  const [value, setValue] = useState('');
  const [left, setLeft] = useState(false);
  const recipient = recipientState({ connected, walletFamily, ticked, value });
  const { amount } = reservesLabel(position.collateral);
  const blocked = recipient.enabled && recipient.check.status !== 'valid';

  return (
    // Line 490's `.card`, full width rather than its 560px.
    <Card aria-label="Loan repaid" className="w-full min-w-0" role="region">
      {/* Line 491: the 44px badge beside the heading, 14px apart. */}
      <div className="flex items-center gap-3.5">
        <DoneMark className="size-11 shrink-0" />
        <div className="leading-font">
          <h2 className="m-0 text-26 font-extrabold tracking-title">
            Loan repaid
          </h2>
          <p className="m-0 text-15 text-mut">
            Your collateral is free to withdraw.
          </p>
        </div>
      </div>
      {/* Line 495: `sf2`, radius 18, 16px 18px, 18px above. */}
      <div className="mt-4.5 rounded-18 bg-sf2 px-4.5 py-4 leading-font">
        <div className="text-13 text-mut2">Collateral to withdraw</div>
        <div className="text-32 font-extrabold tracking-figure break-words">
          {amount}
        </div>
        <div className="text-13 text-mut2">
          ≈ {formatUsdCents(position.collateralUsd)} · {position.chainLabel}
        </div>
      </div>
      {canWithdraw ? (
        <>
          {/* The margin on a wrapper: Checkbox's className styles the box only. */}
          <div className="mt-4.5">
            <Checkbox
              checked={recipient.enabled}
              disabled={recipient.required}
              label="Withdraw to another wallet"
              onCheckedChange={(checked) => {
                setLeft(false);
                setTicked(checked);
              }}
            />
          </div>
          {recipient.enabled ? (
            <TextField
              className="mt-3"
              error={
                left && recipient.check.status === 'invalid'
                  ? 'Enter a valid EVM address (0x…)'
                  : undefined
              }
              hideLabel
              label="Recipient wallet address"
              placeholder="0x…"
              value={value}
              onBlur={() => setLeft(true)}
              onChange={(event) => setValue(event.target.value)}
            />
          ) : null}
          {connected ? (
            <Button
              className="mt-4.5"
              disabled={blocked}
              loading={busy}
              onClick={() => onWithdraw(recipient.address)}>
              Withdraw {amount}
            </Button>
          ) : (
            <Button className="mt-4.5" onClick={onConnect}>
              Connect wallet
            </Button>
          )}
        </>
      ) : (
        <p className="m-0 mt-4.5 text-14 text-mut2">
          Withdrawing from here is coming soon. Your collateral stays safe in{' '}
          {position.marketName} meanwhile.
        </p>
      )}
    </Card>
  );
}
