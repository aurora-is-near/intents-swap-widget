import { Button, Card } from '@aurora-is-near/ui-kit';

import { DoneMark } from '@/domains/borrow/components/DoneMark/DoneMark';

/*
 * "Collateral withdrawn" (Web-WithdrawColl-Done.dc.html lines 509–516,
 * `posWithdrawn`): the loan is closed, and a new one can start.
 */
export function WithdrawnCard({
  amountLabel,
  recipientLabel,
  onNewLoan,
}: {
  amountLabel: string;
  recipientLabel: string;
  onNewLoan: () => void;
}) {
  return (
    <Card
      aria-label="Collateral withdrawn"
      className="w-full px-7 py-10 text-center"
      role="region">
      <DoneMark className="mx-auto block size-14" />
      <h2 className="m-0 mt-5 text-26 leading-font font-extrabold tracking-title">
        Collateral withdrawn
      </h2>
      <p className="m-0 mt-2 mb-5.5 text-16 text-mut">
        {amountLabel}, less the network fee, sent to {recipientLabel}.
      </p>
      <Button className="w-auto px-6.5 py-3.5 text-17" onClick={onNewLoan}>
        Start a new loan
      </Button>
    </Card>
  );
}
