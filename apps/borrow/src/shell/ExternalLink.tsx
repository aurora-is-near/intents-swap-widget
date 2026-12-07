import type { ReactNode } from 'react';

/** Told to screen readers, since the link leaves Borrow's tab. */
const NEW_TAB = '(opens in a new tab)';

type ExternalLinkProps = {
  href: string;
  className: string;
  /** The accessible name of an icon link; text links are named by `children`. */
  label?: string;
  children: ReactNode;
};

/**
 * A link off Borrow: opens in a new tab without the opener, and says so to
 * screen readers (in `aria-label` for an icon, hidden text for text).
 */
export function ExternalLink({
  href,
  className,
  label,
  children,
}: ExternalLinkProps) {
  return (
    <a
      aria-label={label ? `${label} ${NEW_TAB}` : undefined}
      className={className}
      href={href}
      rel="noopener noreferrer"
      target="_blank">
      {children}
      {!label && <span className="sr-only"> {NEW_TAB}</span>}
    </a>
  );
}
