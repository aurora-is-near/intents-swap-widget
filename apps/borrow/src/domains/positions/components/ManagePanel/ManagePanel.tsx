import { Card, Tab, Tabs, TabsList, TabsPanel } from '@aurora-is-near/ui-kit';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/*
 * The card beside an active loan (Web-Position.dc.html lines 436–486):
 * Repay and Add collateral tabs. Without an Add collateral panel (the
 * market can't supply yet: no pinned action) its tab is shown, disabled,
 * marked "Soon".
 */

/** The slider "Repay part" moves focus to. */
export const REPAY_SLIDER_ID = 'repay-amount-slider';

/** The amount field the banner's "Add collateral" moves focus to. */
export const ADD_COLLATERAL_AMOUNT_ID = 'add-collateral-amount';

/** Moves focus to the control `id` names, once its tab's panel is shown. */
const focusAfterShow = (id: string) => {
  requestAnimationFrame(() => {
    const target = document.getElementById(id);
    const control =
      target?.querySelector<HTMLElement>('input, [role="slider"]') ?? target;

    const reduced = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    )?.matches;

    control?.scrollIntoView?.({
      block: 'center',
      behavior: reduced ? 'auto' : 'smooth',
    });
    control?.focus();
  });
};

/** How many times the risk banner asked for each tab. */
export type PanelRequests = { repay: number; add: number };

export function ManagePanel({
  repay,
  addCollateral,
  requests,
}: {
  /** The Repay tab's content. */
  repay: ReactNode;
  /** The Add collateral tab's content; left out, the tab is "Soon". */
  addCollateral?: ReactNode;
  /**
   * Bumped by the risk banner: "Repay part" (`repay`) shows the Repay tab
   * and moves focus to its slider; "Add collateral" (`add`) shows that tab
   * and moves focus to its amount.
   */
  requests: PanelRequests;
}) {
  const [tab, setTab] = useState<'repay' | 'add'>('repay');

  // Requests made before this panel was shown were for another loan's.
  const handled = useRef(requests);

  useEffect(() => {
    if (requests.repay === handled.current.repay) {
      return;
    }

    handled.current = { ...handled.current, repay: requests.repay };

    setTab('repay');
    focusAfterShow(REPAY_SLIDER_ID);
  }, [requests.repay]);

  useEffect(() => {
    if (requests.add === handled.current.add) {
      return;
    }

    handled.current = { ...handled.current, add: requests.add };

    if (!addCollateral) {
      return;
    }

    setTab('add');
    focusAfterShow(ADD_COLLATERAL_AMOUNT_ID);
    // Only on a new request.
  }, [requests.add]);

  return (
    // Line 436: flex 1 1 400px, max-width 520px.
    <Card className="max-w-130 min-w-0 flex-[1_1_400px]">
      <Tabs
        value={addCollateral ? tab : 'repay'}
        onValueChange={(next) => setTab(next as 'repay' | 'add')}>
        {/* Line 439: 8px apart, 6px below. */}
        <TabsList aria-label="Manage position" className="mb-1.5">
          <Tab value="repay">Repay</Tab>
          {addCollateral ? (
            <Tab value="add">Add collateral</Tab>
          ) : (
            <Tab disabled value="add">
              Add collateral
              {/* Chip's look, as a span: a button can't sit inside the tab. */}
              <span className="inline-flex items-center rounded-full border-1.5 border-solid border-bd2 bg-sf px-2 font-sans text-11 leading-font font-semibold text-ink">
                Soon
              </span>
            </Tab>
          )}
        </TabsList>
        <TabsPanel value="repay">{repay}</TabsPanel>
        {addCollateral ? (
          <TabsPanel value="add">{addCollateral}</TabsPanel>
        ) : null}
      </Tabs>
    </Card>
  );
}
