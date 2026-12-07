import { cn } from '@aurora-is-near/ui-kit';

type LogoProps = {
  /**
   * `ink` follows the theme (the header); `light` is the footer's fixed
   * #F5F6F4 on its dark band in both themes.
   */
  tone?: 'ink' | 'light';
};

/*
 * Per tone: the colour of the mark and wordmark, and of "Intents".
 * intents.aurora.dev's are #15171C / #565A63 in its header and #F2F3F5 /
 * #83878F in its footer; these are Borrow's nearest tokens.
 */
const TONES = {
  ink: { mark: 'text-ink', intents: 'text-mut2' },
  light: { mark: 'text-footer-logo', intents: 'text-footer-mut2' },
} as const;

/**
 * The Aurora Intents brand, as intents.aurora.dev draws it: the rounded
 * triangle, 21×21, 9px gap, the AURORA wordmark 15px tall, 7px gap, then
 * "Intents" 18px / 500 at -0.03em, 1px low. The site sets "Intents" in
 * Onest; Borrow has no Onest, so it is in the app's font. At ≤640px it
 * shrinks to fit the header's first row beside the theme and wallet
 * buttons.
 */
export function Logo({ tone = 'ink' }: LogoProps) {
  const { mark, intents } = TONES[tone];

  return (
    <span
      aria-label="Aurora Intents"
      className={cn(
        'flex items-center gap-2.25',
        tone === 'ink' && 'mobile:gap-1.75',
        mark,
      )}
      role="img">
      <svg
        aria-hidden="true"
        className={cn(
          'block h-5.25 w-5.25',
          tone === 'ink' && 'mobile:h-4.5 mobile:w-4.5',
        )}
        fill="none"
        viewBox="0 0 512 512">
        <path
          d="M255.995 56C227.587 56 201.618 72.0497 188.914 97.4572L63.9181 347.461C52.2936 370.71 53.5358 398.321 67.2006 420.428C80.8653 442.535 105.003 456 131 456H381C406.997 456 431.135 442.544 444.799 420.428C458.464 398.321 459.706 370.71 448.082 347.461L323.077 97.4572C310.373 72.0497 284.404 56 255.995 56Z"
          fill="currentColor"
        />
      </svg>
      <span
        className={cn(
          'inline-flex items-center gap-1.75',
          tone === 'ink' && 'mobile:gap-1.5',
        )}>
        <svg
          aria-hidden="true"
          className={cn('block h-3.75 w-auto', tone === 'ink' && 'mobile:h-3')}
          fill="currentColor"
          viewBox="620 262 1175 188">
          <path d="M652.11,443.93h-24.67c-1.7,0-2.87-1.71-2.26-3.29l65.29-168.63c.54-1.4,1.89-2.32,3.39-2.32h30.87c1.5,0,2.84,.92,3.39,2.32l65.29,168.63c.61,1.59-.56,3.29-2.26,3.29h-24.67c-1.01,0-1.91-.62-2.26-1.56l-52.65-138.84c-.79-2.08-3.74-2.08-4.53,0l-52.66,138.84c-.36,.94-1.26,1.56-2.26,1.56Z" />
          <path d="M977.37,269.45c1.34,0,2.42,1.08,2.42,2.42v102.52c0,48.61-30.41,72.53-70.54,72.53s-70.54-23.93-70.54-72.53v-102.52c0-1.34,1.08-2.42,2.42-2.42h23.82c1.34,0,2.42,1.08,2.42,2.42v100.77c0,33.9,17.7,47.36,41.88,47.36s41.88-13.46,41.88-47.36v-100.77c0-1.34,1.08-2.42,2.42-2.42h23.82Z" />
          <path d="M1174.8,440.02l-48.97-62.55c27.63-5.23,43.81-23.9,43.81-52.52,0-32.86-21.41-55.26-59.24-55.26h-68.31c-2,0-3.63,1.63-3.63,3.63h0c0,12.84,10.41,23.25,23.25,23.25h45.7c22.9,0,33.85,11.7,33.85,28.63s-10.71,28.88-33.85,28.88h-65.32c-2,0-3.63,1.63-3.63,3.63v83.81c0,1.34,1.08,2.42,2.42,2.42h23.29c1.34,0,2.42-1.08,2.42-2.42v-62.55h26.88l42.52,55.49c4.58,5.98,11.68,9.48,19.21,9.48h17.69c2.02,0,3.15-2.32,1.91-3.91Z" />
          <path d="M1395.01,356.69c-.25,51.35-39.38,90.23-90.48,90.23s-90.48-38.88-90.48-90.23,39.38-90.23,90.48-90.23,90.23,38.88,90.48,90.23Zm-152.55,0c0,36.39,26.67,63.31,62.07,63.31s61.82-26.92,61.82-63.31-26.67-63.31-61.82-63.31-62.07,26.92-62.07,63.31Z" />
          <path d="M1579.7,440.02l-48.97-62.55c27.63-5.23,43.81-23.9,43.81-52.52,0-32.86-21.41-55.26-59.24-55.26h-68.31c-2,0-3.63,1.63-3.63,3.63h0c0,12.84,10.41,23.25,23.25,23.25h45.7c22.9,0,33.85,11.7,33.85,28.63s-10.71,28.88-33.85,28.88h-65.32c-2,0-3.63,1.63-3.63,3.63v83.81c0,1.34,1.08,2.42,2.42,2.42h23.29c1.34,0,2.42-1.08,2.42-2.42v-62.55h26.88l42.52,55.49c4.58,5.98,11.68,9.48,19.21,9.48h17.69c2.02,0,3.15-2.32,1.91-3.91Z" />
          <path d="M1649.05,443.93h-24.67c-1.7,0-2.87-1.71-2.26-3.29l65.29-168.63c.54-1.4,1.89-2.32,3.39-2.32h30.87c1.5,0,2.84,.92,3.39,2.32l65.29,168.63c.61,1.59-.56,3.29-2.26,3.29h-24.67c-1.01,0-1.91-.62-2.26-1.56l-52.65-138.84c-.79-2.08-3.74-2.08-4.53,0l-52.66,138.84c-.36,.94-1.26,1.56-2.26,1.56Z" />
        </svg>
        <span
          className={cn(
            'relative top-px text-18 leading-none font-medium tracking-figure',
            tone === 'ink' && 'mobile:text-15',
            intents,
          )}>
          Intents
        </span>
      </span>
    </span>
  );
}
