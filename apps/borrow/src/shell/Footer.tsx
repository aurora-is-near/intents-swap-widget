import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { ExternalLink } from './ExternalLink';
import { LINKS } from './links';
import { Logo } from './Logo';
import { useBorrowOn } from './useBorrowOn';
import { XIcon } from './XIcon';

/** Keyboard focus on the dark band: a light ring. */
const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-footer-ink focus-visible:outline-solid';

/**
 * A `.soc` social link (Web-Borrow-NotConnected.dc.html lines 89–91): 40×40,
 * radius 12, 1px `#3A4046` border.
 */
function SocialLink({
  label,
  href,
  children,
}: {
  label: string;
  href: string;
  children: ReactNode;
}) {
  return (
    <ExternalLink
      className={`box-border inline-flex h-10 w-10 items-center justify-center rounded-12 border border-solid border-footer-soc-bd transition-colors duration-200 hover:border-footer-link ${FOCUS}`}
      href={href}
      label={label}>
      {children}
    </ExternalLink>
  );
}

/** A footer link: an in-app section (`to`) or an external page (`href`). */
type FooterItem =
  | { label: string; to: '/' | '/swap' }
  | { label: string; href: string };

/** A `.flink` (lines 87–88, 91): 15px `#C9CEC8`, `#FFFFFD` on hover. */
const FOOTER_LINK = `block rounded-2 text-15 text-footer-link no-underline transition-colors duration-200 hover:text-footer-link-hover ${FOCUS}`;

function FooterLink(item: FooterItem) {
  if ('to' in item) {
    return (
      <Link className={FOOTER_LINK} to={item.to}>
        {item.label}
      </Link>
    );
  }

  return (
    <ExternalLink className={FOOTER_LINK} href={item.href}>
      {item.label}
    </ExternalLink>
  );
}

/** A link column (line 1036): a 13px / 700 heading, the links 12px apart. */
function LinkColumn({ title, links }: { title: string; links: FooterItem[] }) {
  return (
    <div className="flex min-w-30 flex-col gap-3">
      <h2 className="m-0 mb-1 text-13 font-bold text-footer-mut2">{title}</h2>
      {links.map((link) => (
        <FooterLink key={link.label} {...link} />
      ))}
    </div>
  );
}

/** A legal link in the copyright row: 13px, the row's muted colour. */
function LegalLink({ label, href }: { label: string; href: string }) {
  return (
    <ExternalLink
      className={`rounded-2 text-footer-mut2 no-underline transition-colors duration-200 hover:text-footer-link-hover ${FOCUS}`}
      href={href}>
      {label}
    </ExternalLink>
  );
}

/**
 * The footer, Web-Borrow-NotConnected.dc.html lines 1028–1043: logo (a
 * link home), tagline and social links beside the Product and Developers
 * columns, then the copyright with Privacy · Terms. Swap and Borrow go to
 * the app's own sections; the external URLs are in src/shell/links.ts and
 * open in a new tab. Earn and Status are left out: neither has a page.
 *
 * Dark in both themes: band #141619 with a #2A2E33 top border, text #E8EBE6,
 * margin-top 48, padding 48px 0 26px. Its inner `.wrap` has no bottom
 * padding: 0 24px, and 0 16px at ≤640px (line 108). None of these colours
 * has a kit token, since the band does not follow the theme.
 */
export function Footer() {
  // Borrow, and a home link to it, only with `?borrow=true` (`useBorrowOn`).
  const borrowOn = useBorrowOn();
  const products: FooterItem[] = borrowOn
    ? [
        { label: 'Swap', to: '/swap' },
        { label: 'Borrow', to: '/' },
      ]
    : [{ label: 'Swap', to: '/swap' }];

  return (
    <footer className="mt-12 border-t border-solid border-t-footer-bd bg-footer pt-12 pb-6.5 text-footer-ink">
      <div className="mx-auto box-border max-w-300 px-6 mobile:px-4">
        <div className="flex flex-wrap justify-between gap-9">
          <div className="max-w-85">
            <Link
              aria-label="Aurora Intents home"
              className={`inline-flex rounded-2 ${FOCUS}`}
              to={borrowOn ? '/' : '/swap'}>
              <Logo tone="light" />
            </Link>
            <p className="mt-3.5 mb-0 text-15/normal text-footer-mut">
              Borrow, swap and earn on any chain from one signature.
            </p>
            <div className="mt-5 flex gap-2.5">
              <SocialLink href={LINKS.x} label="X">
                <XIcon className="fill-footer-ink" />
              </SocialLink>
              <SocialLink href={LINKS.youtube} label="YouTube">
                <svg
                  aria-hidden="true"
                  height="20"
                  viewBox="0 0 24 24"
                  width="20">
                  <rect
                    className="stroke-footer-ink"
                    fill="none"
                    height="14"
                    rx="4"
                    strokeWidth="1.8"
                    width="20"
                    x="2"
                    y="5"
                  />
                  <path className="fill-footer-ink" d="M10 9l5 3-5 3z" />
                </svg>
              </SocialLink>
              <SocialLink href={LINKS.telegram} label="Telegram">
                <svg
                  aria-hidden="true"
                  height="20"
                  viewBox="0 0 24 24"
                  width="20">
                  <path
                    className="stroke-footer-ink"
                    d="M21 4L3 11l6 2 2 6 3-4 5 4z"
                    fill="none"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                  />
                </svg>
              </SocialLink>
            </div>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-16">
            <LinkColumn links={products} title="Product" />
            <LinkColumn
              links={[
                { label: 'Documentation', href: LINKS.docs },
                { label: 'Borrow API', href: LINKS.borrowApi },
              ]}
              title="Developers"
            />
          </nav>
        </div>
        <div className="mt-8.5 flex flex-wrap justify-between gap-2 border-t border-solid border-t-footer-bd pt-4.5 text-13 text-footer-mut2">
          <small className="text-13">
            © 2026 Aurora. All rights reserved.
          </small>
          <span>
            <LegalLink href={LINKS.privacy} label="Privacy" />
            {' · '}
            <LegalLink href={LINKS.terms} label="Terms" />
          </span>
        </div>
      </div>
    </footer>
  );
}
