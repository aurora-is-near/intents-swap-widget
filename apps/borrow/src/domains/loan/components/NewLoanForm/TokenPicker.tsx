import { Chip, Text } from '@aurora-is-near/ui-kit';

import { ALL_CHAINS_COLOR, chainOf } from '../../utils/chains';
import { ALL, GROUPS } from './tokenOptions';
import type { FilterValue } from './tokenOptions';

type TokenFiltersProps = {
  /** Chain slugs, in order. */
  chains: readonly string[];
  value: FilterValue;
  onChange: (value: FilterValue) => void;
  /** The All / ETH / BTC row; off leaves the chains alone (Repay with). */
  groups?: boolean;
};

/** A chip's leading icon: 16px, round, decorative (the label names it). */
function ChipIcon({ src }: { src: string }) {
  return (
    <img
      alt=""
      aria-hidden="true"
      className="-ml-1 size-4 shrink-0 rounded-full"
      height={16}
      src={src}
      width={16}
    />
  );
}

/**
 * The picker's two chip rows (lines 232–241): groups, 8px above the chains,
 * each wrapping with a 6px gap. The ETH and BTC chips and the chain chips
 * lead with an icon; a chain without one, and "All chains", keep the dot. The
 * Supply and Repay with pickers': the Borrow picker lists its assets without
 * chips.
 */
export function TokenFilters({
  chains,
  value,
  onChange,
  groups = true,
}: TokenFiltersProps) {
  return (
    <>
      {groups ? (
        <div
          aria-label="Token group"
          className="mb-2 flex flex-wrap gap-1.5"
          role="group">
          {GROUPS.map(({ id, label, icon }) => (
            <Chip
              key={id}
              pressed={value.group === id}
              onClick={() => onChange({ ...value, group: id })}>
              {icon ? <ChipIcon src={icon} /> : null}
              {label}
            </Chip>
          ))}
        </div>
      ) : null}
      <div aria-label="Chain" className="flex flex-wrap gap-1.5" role="group">
        {[ALL, ...chains].map((slug) => {
          const chain = slug === ALL ? undefined : chainOf(slug);

          return (
            <Chip
              key={slug}
              dotColor={
                chain?.icon ? undefined : (chain?.color ?? ALL_CHAINS_COLOR)
              }
              pressed={value.chain === slug}
              onClick={() => onChange({ ...value, chain: slug })}>
              {chain?.icon ? <ChipIcon src={chain.icon} /> : null}
              {chain?.name ?? 'All chains'}
            </Chip>
          );
        })}
      </div>
    </>
  );
}

/** The section labels (lines 216, 256): 12px, 0.14em, `mut2`. */
export function SectionLabel({
  id,
  children,
}: {
  id: string;
  children: string;
}) {
  return (
    <Text className="mb-2 leading-font" id={id} variant="label">
      {children}
    </Text>
  );
}

/**
 * A picker trigger's name: its section, then what it shows ("SUPPLY WETH
 * Base"), so the two triggers are told apart.
 */
export const triggerLabel = (sectionId: string, triggerId: string) =>
  `${sectionId} ${triggerId}`;
