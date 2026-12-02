import type { SummaryRow } from './utils/getSummary';

/**
 * Line 996: `sf2`, radius 18, padding 4px 16px; each row (line 998) padding
 * 11px 0 with a 1px `bd` top rule, 15px, the label `mut`, the value 600
 * right-aligned and wrapping anywhere (a full recipient address).
 */
export function SummaryRows({ rows }: { rows: SummaryRow[] }) {
  return (
    <dl className="m-0 mt-4 rounded-18 bg-sf2 px-4 py-1">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex justify-between gap-4 border-0 border-t border-solid border-bd py-2.75 text-15 leading-font">
          <dt className="shrink-0 text-mut">{label}</dt>
          <dd className="m-0 min-w-0 text-right font-semibold [overflow-wrap:anywhere]">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
