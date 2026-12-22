import type { Totals } from '../../api/types';
import { formatMoneyShort } from '../../lib/money';

/** What a row needs to say about money: "Pago", or how much is still missing. */
export function DueAmount({ totals }: { totals: Totals }) {
  if (totals.status === 'paid') {
    return (
      <span className="inline-flex h-7 items-center rounded-full bg-success-soft px-2.5 text-[14px] font-semibold text-success">
        Pago
      </span>
    );
  }
  return (
    <span className="text-right leading-tight">
      <span className={`block text-[16px] font-semibold tabular ${totals.status === 'partial' ? 'text-warning' : 'text-danger'}`}>
        {formatMoneyShort(totals.dueCents)}
      </span>
      <span className="block text-[13px] text-muted">{totals.status === 'partial' ? 'falta' : 'não pago'}</span>
    </span>
  );
}
