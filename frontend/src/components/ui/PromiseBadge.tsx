import { CalendarClock } from 'lucide-react';
import type { PaymentPromise } from '../../api/types';
import { formatDayMonth } from '../../lib/dates';

export function PromiseBadge({ promise }: { promise: PaymentPromise }) {
  return (
    <span
      className={`inline-flex h-7 items-center gap-1.5 rounded-full whitespace-nowrap px-2.5 text-[13px] font-semibold ${
        promise.overdue ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand dark:text-ink'
      }`}
    >
      <CalendarClock aria-hidden className="size-4" />
      {promise.overdue ? `Promessa venceu ${formatDayMonth(promise.dueOn)}` : `Promessa ${formatDayMonth(promise.dueOn)}`}
    </span>
  );
}
