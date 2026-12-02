import {
  Banner,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  StepProgress,
} from '@aurora-is-near/ui-kit';
import { useRef } from 'react';
import type { Step } from '@aurora-is-near/ui-kit';

import { SummaryRows } from '@/domains/borrow/components/BorrowDialog/SummaryRows';
import { DoneMark } from '@/domains/borrow/components/DoneMark/DoneMark';
import type { SummaryRow } from '@/domains/borrow/components/BorrowDialog/utils/getSummary';

import type { ManageRecoveryAction } from '../../flow/types';
import type { ManageDialogStep, ManagePendingNote } from '../../flow/view';
import type { ManageErrorCopy } from './errorCopy';

/*
 * The confirm, pending and done modal of a repay, withdraw or Add
 * collateral: the Easy Borrow modal (Web-Repay-Confirm.dc.html lines
 * 968–1025), as borrow's
 * (`BorrowDialog`) draws it, with each operation's words. The kit's dialog
 * turns into a bottom sheet at 640px, as the Mob-* artboards do.
 */

/** What an operation's dialog says, beside the flow's step. */
export type ManageDialogContent<K extends string> = {
  /** Confirm and pending (line 1460's `title` / `sub`). */
  title: string;
  description: string;
  /** The steps' accessible name. */
  progressLabel: string;
  /** The rows; `undefined` hides them (a restored request, an early error). */
  rows: SummaryRow[] | undefined;
  /** The three steps' labels. */
  steps: readonly [string, string, string];
  /** The pending note while the service runs the rest. */
  workingNote: string;
  done: { title: string; text: string; button: string };
  errorCopy: (kind: K, cause: unknown) => ManageErrorCopy;
};

type ManageDialogProps<K extends string> = {
  step: ManageDialogStep<K> | undefined;
  content: ManageDialogContent<K>;
  onConfirm: () => void;
  /** Cancel, the close or done button, Escape or an outside press. */
  onClose: () => void;
  /** The error dialog's button. */
  onAction: (action: ManageRecoveryAction) => void;
};

const CANCEL_COPY = {
  declined: {
    title: 'Cancel the unsigned request',
    text: 'You didn’t approve the request, but it was already created and blocks new requests from this wallet until it’s cancelled. Confirm the cancellation in your wallet. Nothing was sent.',
  },
  previous: {
    title: 'Cancel your earlier request first',
    text: 'An earlier request from this wallet was never completed and blocks this one. Confirm its cancellation in your wallet, then sign the new request. Nothing was sent for it.',
  },
} as const;

const pendingNote = (note: ManagePendingNote, workingNote: string) => {
  switch (note) {
    case 'sign':
      return 'Sign the request in your wallet.';
    case 'deposit':
      return 'Request signed. Now confirm the deposit transaction in your wallet. Don’t close this window.';
    case 'awaitingDeposit':
      return 'Waiting for your deposit to arrive. If you already sent it, it’s picked up here; if you didn’t, the request expires on its own.';
    default:
      return workingNote;
  }
};

/** A step's status against the step at `at`: done before it, `current` at it. */
const statusAt = (
  index: number,
  at: number,
  current: Step['status'],
): Step['status'] => {
  if (index < at) {
    return 'done';
  }

  return index === at ? current : 'waiting';
};

/** The steps' statuses for the dialog's step. */
const stepStatuses = <K extends string>(
  labels: readonly string[],
  step: ManageDialogStep<K>,
  warn: boolean,
): Step[] =>
  labels.map((label, index) => {
    switch (step.kind) {
      case 'done':
        return { label, status: 'done' };
      case 'pending':
        return { label, status: statusAt(index, step.active, 'active') };
      case 'error':
        // A warning is still tracked: its step stays active.
        return {
          label,
          status: statusAt(index, step.failedAt, warn ? 'active' : 'failed'),
        };
      default:
        return { label, status: 'waiting' };
    }
  });

/** How each dialog closes: pending and cancelling wait for the wallet. */
const closesOf = <K extends string>(step: ManageDialogStep<K> | undefined) => {
  if (!step) {
    return { closeButton: false, dismissible: true };
  }

  if (step.kind === 'pending') {
    return { closeButton: step.closable, dismissible: step.closable };
  }

  return step.kind === 'cancelling'
    ? { closeButton: false, dismissible: false }
    : { closeButton: step.kind !== 'done', dismissible: true };
};

function DoneContent({
  done,
  onClose,
}: {
  done: ManageDialogContent<string>['done'];
  onClose: () => void;
}) {
  return (
    <>
      {/* As borrow's done dialog (Web-Borrow.dc.html lines 971–976). */}
      <div className="pt-3.5 pb-1.5 text-center">
        <DoneMark className="mx-auto block" />
        <DialogTitle className="mt-4.5 text-28">{done.title}</DialogTitle>
        <DialogDescription className="mt-2.5 text-16 leading-1.45">
          {done.text}
        </DialogDescription>
      </div>
      <Button className="mt-5.5" onClick={onClose}>
        {done.button}
      </Button>
    </>
  );
}

/** The error, cancellation or "taking longer" banner above the rows. */
function StepBanner<K extends string>({
  step,
  errorCopy,
}: {
  step: ManageDialogStep<K>;
  errorCopy: ManageErrorCopy | undefined;
}) {
  if (errorCopy) {
    return (
      <Banner
        className="mt-4"
        title={errorCopy.title}
        tone={errorCopy.tone === 'warn' ? 'warning' : 'danger'}>
        {errorCopy.text}
      </Banner>
    );
  }

  if (step.kind === 'cancelling') {
    return (
      <Banner
        className="mt-4"
        title={CANCEL_COPY[step.reason].title}
        tone="warning">
        {CANCEL_COPY[step.reason].text}
      </Banner>
    );
  }

  return step.kind === 'pending' && step.warning ? (
    <Banner className="mt-4" title="Taking longer than usual" tone="warning">
      The network is slow right now. Your funds are held safely by the request
      and will arrive, or be refunded automatically. You can close this window;
      we keep tracking it.
    </Banner>
  ) : null;
}

/** A button and Cancel under it (lines 1013–1019). */
function Actions({
  label,
  onPrimary,
  onClose,
}: {
  label: string;
  onPrimary: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <Button className="mt-5" onClick={onPrimary}>
        {label}
      </Button>
      <div className="mt-3 text-center">
        <Button variant="link" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </>
  );
}

/** Line 1020: 14px `mut2`, centred, 20px above. */
function WaitNote({ children }: { children: string }) {
  return (
    <p
      className="m-0 mt-5 text-center text-14 leading-font text-mut2"
      role="status">
      {children}
    </p>
  );
}

/** The buttons, or the note, under the steps. */
function Footer<K extends string>({
  step,
  content,
  errorCopy,
  onConfirm,
  onClose,
  onAction,
}: {
  step: ManageDialogStep<K>;
  content: ManageDialogContent<K>;
  errorCopy: ManageErrorCopy | undefined;
} & Pick<ManageDialogProps<K>, 'onConfirm' | 'onClose' | 'onAction'>) {
  switch (step.kind) {
    case 'confirm':
      return (
        <Actions
          label="Confirm in wallet"
          onClose={onClose}
          onPrimary={onConfirm}
        />
      );
    case 'error':
      return (
        <Actions
          label={errorCopy?.button ?? 'Close'}
          onClose={onClose}
          onPrimary={() => onAction(step.action)}
        />
      );
    case 'pending':
      return (
        <>
          <WaitNote>{pendingNote(step.note, content.workingNote)}</WaitNote>
          {step.closable ? (
            <Button className="mt-5" onClick={onClose}>
              Close
            </Button>
          ) : null}
        </>
      );
    case 'cancelling':
      return <WaitNote>Confirm the cancellation in your wallet.</WaitNote>;
    default:
      return null;
  }
}

export function ManageDialog<K extends string>({
  step,
  content,
  onConfirm,
  onClose,
  onAction,
}: ManageDialogProps<K>) {
  // The last content shown, kept while the dialog animates out.
  const last = useRef<{
    step: ManageDialogStep<K>;
    content: ManageDialogContent<K>;
  }>(undefined);

  if (step) {
    last.current = { step, content };
  }

  const shown = last.current;
  const closes = closesOf(step);
  const errorCopy =
    shown?.step.kind === 'error'
      ? shown.content.errorCopy(shown.step.error, shown.step.cause)
      : undefined;

  return (
    <Dialog
      closeButton={closes.closeButton}
      dismissible={closes.dismissible}
      open={step !== undefined}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}>
      {shown ? (
        <DialogContent>
          {shown.step.kind === 'done' ? (
            <DoneContent done={shown.content.done} onClose={onClose} />
          ) : (
            <>
              <DialogTitle>{shown.content.title}</DialogTitle>
              <DialogDescription>{shown.content.description}</DialogDescription>
              <StepBanner errorCopy={errorCopy} step={shown.step} />
              {shown.content.rows ? (
                <SummaryRows rows={shown.content.rows} />
              ) : null}
              <StepProgress
                aria-label={shown.content.progressLabel}
                className="mt-4"
                steps={stepStatuses(
                  shown.content.steps,
                  shown.step,
                  errorCopy?.tone === 'warn',
                )}
              />
              <Footer
                content={shown.content}
                errorCopy={errorCopy}
                step={shown.step}
                onAction={onAction}
                onClose={onClose}
                onConfirm={onConfirm}
              />
            </>
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
