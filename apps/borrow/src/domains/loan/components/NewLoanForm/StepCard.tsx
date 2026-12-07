import { Card, cn } from '@aurora-is-near/ui-kit';
import type { ReactNode } from 'react';

type StepCardProps = {
  /** The step's number in the circle. */
  step: number;
  /** The heading's id: the step's region and its pickers are named by it. */
  titleId: string;
  title: string;
  description: string;
  /** Shown right of the heading, such as the held balance. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
};

/**
 * One step of the New loan form, from the "Borrow · 3 steps" artboard: a
 * card headed by the step's number in a 32px `ink` circle (15px / 800 `sf`),
 * the title 22px / 800 at -0.02em beside it, 14px apart and centred on the
 * circle, and the description 15px `mut` under the title. The content
 * starts 18px below.
 *
 * The number is decorative: the order shows on the page, and the heading
 * names the step's region and the pickers in it.
 */
export function StepCard({
  step,
  titleId,
  title,
  description,
  aside,
  className,
  children,
}: StepCardProps) {
  return (
    <Card
      aria-labelledby={titleId}
      className={cn('min-w-0', className)}
      role="region">
      <div className="mb-4.5 flex items-start justify-between gap-3">
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3.5">
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-full bg-ink text-15 leading-none font-extrabold text-sf">
            {step}
          </span>
          <h2
            className="m-0 text-22 leading-1.15 font-extrabold tracking-title text-ink"
            id={titleId}>
            {title}
          </h2>
          <p className="col-start-2 m-0 text-15 leading-1.45 text-mut">
            {description}
          </p>
        </div>
        {aside ? <div className="shrink-0 pt-2">{aside}</div> : null}
      </div>
      {children}
    </Card>
  );
}
