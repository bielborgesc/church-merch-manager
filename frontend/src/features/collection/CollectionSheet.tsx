import { Link } from 'react-router-dom';
import { CalendarClock, ChevronRight } from 'lucide-react';
import type { Campaign, OrderSummary } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { can } from '../../auth/permissions';
import { Button } from '../../components/ui/Button';
import { PromiseBadge } from '../../components/ui/PromiseBadge';
import { Sheet } from '../../components/ui/Sheet';
import { batchLabel } from '../../lib/catalog';
import { formatDate } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { formatPhone } from '../../lib/phone';
import { WhatsAppButton } from './WhatsAppButton';

interface CollectionSheetProps {
  order: OrderSummary | null;
  campaign: Campaign;
  onClose: () => void;
  onReceive: (order: OrderSummary) => void;
  onPromise: (order: OrderSummary) => void;
}

/** Everything about charging one person, one tap from the list. */
export function CollectionSheet({ order, campaign, onClose, onReceive, onPromise }: CollectionSheetProps) {
  const user = useCurrentUser();
  return (
    <Sheet
      open={order !== null}
      onClose={onClose}
      title={order?.person.name ?? ''}
      description={order && [formatPhone(order.person.phone), batchLabel(order.batch.number)].filter(Boolean).join(' · ')}
    >
      {order && (
        <div className="space-y-4 pt-2 pb-2">
          <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-fill/70 p-4 text-center">
            <Figure label="Total" value={formatMoney(order.totals.totalCents)} />
            <Figure label="Pago" value={formatMoney(order.totals.paidCents)} />
            <Figure label="Falta" value={formatMoney(order.totals.dueCents)} strong />
          </dl>
          {order.lastPaymentOn && <p className="px-1 text-[14px] text-muted">Último pagamento em {formatDate(order.lastPaymentOn)}.</p>}
          {order.promise && (
            <div className="space-y-1 px-1">
              <PromiseBadge promise={order.promise} />
              {order.promise.note && <p className="text-[15px] text-muted">“{order.promise.note}”</p>}
            </div>
          )}

          <div className="space-y-2">
            {can(user.role, 'payments:register') && order.totals.dueCents > 0 && (
              <Button size="lg" fullWidth onClick={() => onReceive(order)}>
                Recebi {formatMoney(order.totals.dueCents)}
              </Button>
            )}
            {can(user.role, 'collection:message') && order.totals.dueCents > 0 && (
              <WhatsAppButton order={order} campaign={campaign} />
            )}
            {can(user.role, 'promises:change') && order.totals.dueCents > 0 && (
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                icon={<CalendarClock aria-hidden className="size-5" />}
                onClick={() => onPromise(order)}
              >
                {order.promise ? 'Mudar promessa' : 'Anotar promessa'}
              </Button>
            )}
          </div>

          <Link
            to={`/pedidos/${order.id}`}
            className="flex min-h-12 items-center justify-between rounded-xl px-1 text-[16px] font-semibold text-brand dark:text-accent"
          >
            Ver pedido completo
            <ChevronRight aria-hidden className="size-5" />
          </Link>
        </div>
      )}
    </Sheet>
  );
}

function Figure({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`mt-0.5 text-[16px] tabular ${strong ? 'font-bold' : 'font-medium'}`}>{value}</dd>
    </div>
  );
}
