import type { CtaState } from '../../model/ctaState';

/**
 * The form's errors that belong to one field, as text that says how to
 * resolve them: the amount above the balance under the collateral amount,
 * an LTV no market lends at under the slider. The call to action names
 * them too, but it is disabled, so keyboard and screen reader users could
 * not reach it there.
 */
export const FIELD_ERRORS = {
  insufficientBalance: 'Insufficient balance. Reduce the amount or add funds.',
  ltvTooHigh:
    'LTV too high: no market lends at this loan to value. Lower the LTV to borrow.',
} as const satisfies Partial<Record<CtaState['kind'], string>>;

export type FieldErrorKind = keyof typeof FIELD_ERRORS;

/** The message for `kind` while the form's field error (`fieldError`) is it. */
export const fieldErrorOf = (
  fieldError: FieldErrorKind | undefined,
  kind: FieldErrorKind,
): string | undefined => (fieldError === kind ? FIELD_ERRORS[kind] : undefined);

/**
 * A field's error line, in `neg` (6.7:1 on `sf` light, 7.7:1 dark). Always
 * in the DOM as an alert, with its text filled when the error appears, so
 * screen readers announce it then; empty, it takes no space. The field
 * points `aria-describedby` at `id` only while there is a message.
 */
export function FieldError({
  id,
  message,
}: {
  id: string;
  message: string | undefined;
}) {
  return (
    <p
      className={message ? 'm-0 mt-2 text-12 text-neg' : 'm-0'}
      id={id}
      role="alert">
      {message}
    </p>
  );
}
