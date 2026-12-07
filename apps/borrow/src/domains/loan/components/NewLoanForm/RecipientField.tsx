import { cn, Text, TextField } from '@aurora-is-near/ui-kit';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';

import { validateRecipient } from '../../model/recipient';

/** An EVM address's length, `0x` and 40 hex digits. */
const ADDRESS_LENGTH = 42;

type RecipientFieldProps = {
  /** "Another wallet" is picked. */
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  value: string;
  onValueChange: (value: string) => void;
  /**
   * The chain the loan lands on: the selected market's, while one is
   * selected. The options name it and the default one leads with its dot.
   */
  chain?: { name: string; color: string };
  /**
   * Why a recipient is required, such as "Required: your wallet can't
   * receive on Base". When set, "Another wallet" is picked and the default
   * is off, and this line shows under the options.
   */
  lockedReason?: string;
};

/**
 * One option card: 1.5px `bd`, radius 18, padding 16px 20px; the title
 * 16px / 700, the description 14px `mut` under it. Picked, a 3px `ink`
 * border on `tint` with the padding taken in to keep the box, as a picked
 * market card. A native radio, hidden, takes the clicks and the keyboard.
 */
function ReceiveOption({
  name,
  checked,
  disabled = false,
  onSelect,
  title,
  description,
}: {
  name: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  title: ReactNode;
  description: string;
}) {
  return (
    <label
      className={cn(
        'box-border flex min-w-0 flex-col gap-0.5 rounded-18 border-1.5 border-solid border-bd bg-sf px-5 py-4 font-sans leading-font text-ink',
        'cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink has-focus-visible:outline-solid',
        !disabled && 'hover:border-mid',
        checked &&
          'border-3 border-ink bg-tint px-[18.5px] py-[14.5px] hover:border-ink',
        disabled && 'cursor-not-allowed opacity-55',
      )}>
      <input
        checked={checked}
        className="sr-only"
        disabled={disabled}
        name={name}
        type="radio"
        onChange={onSelect}
      />
      <span className="flex items-center gap-2 text-16 font-bold">{title}</span>
      <span className="text-14 leading-1.4 text-mut">{description}</span>
    </label>
  );
}

/**
 * "Receive on" (the "Borrow · 3 steps" artboard): 20px under the slider,
 * above a 1px `bd` rule with 20px padding; the 12px label, then two option
 * cards side by side, 10px apart. "To your wallet" is the default;
 * "Another wallet" reveals the address box 16px under them, under its
 * 14px / 600 label.
 *
 * The artboard's copy ("Back to Ethereum", "Another chain or another
 * wallet") and its destination-chain chips promise delivery to another
 * chain, which the borrow can't do: the loan lands on the market's chain.
 * So the options say where it lands, and there are no chips (decided). EVM
 * addresses only, placeholder `0x…` (decided: no ENS). An invalid address
 * shows its error once the field is left or a full address's length is
 * reached, so typing one out is not flagged on its first character.
 *
 * With `lockedReason` (a non-EVM wallet, which can't receive on the
 * market's chain), "Another wallet" is picked, the default is off, and the
 * reason shows under the options in 13px `mut`, the style of the field's
 * error line. The picked option stays enabled, so the group keeps its place
 * in the tab order and the reason, its description, is read on focus. No
 * artboard draws this state.
 */
export function RecipientField({
  enabled,
  onEnabledChange,
  value,
  onValueChange,
  chain,
  lockedReason,
}: RecipientFieldProps) {
  const [left, setLeft] = useState(false);
  const labelId = useId();
  const reasonId = useId();
  const name = useId();
  const locked = lockedReason !== undefined;
  const open = enabled || locked;
  const check = validateRecipient(value);
  const showError =
    check.status === 'invalid' &&
    (left || value.trim().length >= ADDRESS_LENGTH);

  const pick = (another: boolean) => {
    setLeft(false);
    onEnabledChange(another);
  };

  return (
    <div className="mt-5 border-0 border-t border-solid border-bd pt-5">
      <Text className="mb-3.5 leading-font" id={labelId} variant="label">
        RECEIVE ON
      </Text>
      <div
        aria-describedby={locked ? reasonId : undefined}
        aria-labelledby={labelId}
        className="grid grid-cols-2 gap-2.5"
        role="radiogroup">
        <ReceiveOption
          checked={!open}
          description={
            chain
              ? `Default · on ${chain.name}, same wallet`
              : 'Default · the market’s chain, same wallet'
          }
          disabled={locked}
          name={name}
          title={
            <>
              {chain ? (
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: chain.color }}
                />
              ) : null}
              To your wallet
            </>
          }
          onSelect={() => pick(false)}
        />
        <ReceiveOption
          checked={open}
          description={
            chain ? `An EVM address on ${chain.name}` : 'Any EVM address'
          }
          name={name}
          title="Another wallet"
          onSelect={() => pick(true)}
        />
      </div>
      {locked ? (
        <p className="m-0 mt-2 font-sans text-13 text-mut" id={reasonId}>
          {lockedReason}
        </p>
      ) : null}
      {open ? (
        <div className="mt-4">
          <p
            aria-hidden="true"
            className="m-0 mb-2 font-sans text-14 leading-font font-semibold text-mut">
            Recipient wallet
          </p>
          <TextField
            error={showError ? 'Enter a valid EVM address (0x…)' : undefined}
            hideLabel
            label="Recipient wallet address"
            placeholder="0x…"
            value={value}
            onBlur={() => setLeft(true)}
            onChange={(event) => onValueChange(event.target.value)}
          />
        </div>
      ) : null}
    </div>
  );
}
