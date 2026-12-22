import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarClock, ChevronLeft, Ellipsis, Phone, Plus } from 'lucide-react';
import { ApiError } from '../../api/client';
import { paymentsApi } from '../../api/endpoints';
import { useCampaign, useOrder, useOrderChanged } from '../../api/queries';
import type { Campaign, Item, OrderDetail, Payment, PaymentMethod } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { can } from '../../auth/permissions';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { PromiseBadge } from '../../components/ui/PromiseBadge';
import { Section } from '../../components/ui/Section';
import { Sheet } from '../../components/ui/Sheet';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ErrorState, LoadingRows } from '../../components/ui/States';
import { useToast } from '../../components/ui/toastContext';
import { batchLabel, colorOf, itemLabel } from '../../lib/catalog';
import { formatDate, formatDayMonth } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { formatPhone } from '../../lib/phone';
import { PromiseSheet } from '../collection/PromiseSheet';
import { ReceivePaymentSheet } from '../collection/ReceivePaymentSheet';
import { WhatsAppButton } from '../collection/WhatsAppButton';
import { ItemActionsSheet } from './ItemActionsSheet';
import type { NewOrderLocationState } from './NewOrderPage';

const METHOD_LABEL: Record<PaymentMethod, string> = { pix: 'Pix', cash: 'Dinheiro', card: 'Cartão', other: 'Outro' };

export function OrderDetailPage() {
  const { orderId = '' } = useParams();
  const navigate = useNavigate();
  const order = useOrder(orderId);
  const campaign = useCampaign();

  const back = (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/pedidos'))}
      className="flex min-h-11 items-center gap-0.5 rounded-xl pr-3 text-[17px] font-medium text-brand dark:text-accent"
    >
      <ChevronLeft aria-hidden className="size-6" />
      Voltar
    </button>
  );

  return (
    <div className="mx-auto max-w-5xl px-4 lg:px-10">
      {order.isPending || campaign.isPending ? (
        <>
          <PageHeader title=" " leading={back} />
          <div className="mt-6">
            <LoadingRows rows={4} label="Carregando pedido" />
          </div>
        </>
      ) : order.isError ? (
        <>
          <PageHeader title="Pedido" leading={back} />
          <ErrorState error={order.error} onRetry={() => void order.refetch()} />
        </>
      ) : campaign.isError ? (
        <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />
      ) : (
        <OrderContent order={order.data} campaign={campaign.data} back={back} />
      )}
    </div>
  );
}

function OrderContent({ order, campaign, back }: { order: OrderDetail; campaign: Campaign; back: ReactNode }) {
  const user = useCurrentUser();
  const [receiving, setReceiving] = useState(false);
  const [promising, setPromising] = useState(false);
  const [itemInAction, setItemInAction] = useState<Item | null>(null);
  const [voiding, setVoiding] = useState<Payment | null>(null);
  const canChangeItems = can(user.role, 'items:change');
  const owing = order.totals.dueCents > 0;

  return (
    <>
      <PageHeader
        leading={back}
        title={order.person.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2">
            {order.person.phone && (
              <a href={`tel:${order.person.phone}`} className="inline-flex min-h-8 items-center gap-1 font-medium text-brand dark:text-accent">
                <Phone aria-hidden className="size-4" />
                {formatPhone(order.person.phone)}
              </a>
            )}
            <span>{batchLabel(order.batch.number)}</span>
          </span>
        }
      />

      <div className="mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8">
        <div className="space-y-6 lg:order-2 lg:sticky lg:top-6">
          <div className="rounded-2xl bg-surface p-4">
            <div className="flex items-center justify-between">
              <p className="text-[15px] text-muted">{owing ? 'Falta pagar' : 'Situação'}</p>
              <StatusBadge status={order.totals.status} />
            </div>
            <p className="mt-1 font-display text-[40px] leading-none font-bold tabular">
              {owing ? formatMoney(order.totals.dueCents) : 'Tudo pago'}
            </p>
            <p className="mt-2 text-[15px] text-muted tabular">
              Total {formatMoney(order.totals.totalCents)} · pago {formatMoney(order.totals.paidCents)}
            </p>
            {order.totals.creditCents > 0 && (
              <p className="mt-2 rounded-xl bg-warning-soft px-3 py-2 text-[14px] text-warning">
                Crédito de {formatMoney(order.totals.creditCents)}: devolver ou acertar com a tesouraria.
              </p>
            )}
            {order.promise && (
              <div className="mt-3">
                <PromiseBadge promise={order.promise} />
                {order.promise.note && <p className="mt-1 text-[14px] text-muted">“{order.promise.note}”</p>}
              </div>
            )}

            <div className="mt-4 space-y-2">
              {owing && can(user.role, 'payments:register') && (
                <Button size="lg" fullWidth onClick={() => setReceiving(true)}>
                  Recebi
                </Button>
              )}
              {owing && can(user.role, 'collection:message') && <WhatsAppButton order={order} campaign={campaign} />}
              {owing && can(user.role, 'promises:change') && (
                <Button variant="secondary" fullWidth icon={<CalendarClock aria-hidden className="size-5" />} onClick={() => setPromising(true)}>
                  {order.promise ? 'Mudar promessa' : 'Anotar promessa'}
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-6 lg:order-1 lg:mt-0">
          <Section
            title="Peças"
            trailing={
              can(user.role, 'orders:create') && (
                <Link
                  to="/pedidos/novo"
                  state={{ person: { ...order.person, orders: [{ id: order.id, batchId: order.batch.id }] } } satisfies NewOrderLocationState}
                  className="-my-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-[15px] font-semibold text-brand dark:text-accent"
                >
                  <Plus aria-hidden className="size-4" />
                  Adicionar peças
                </Link>
              )
            }
          >
            <ul>
              {order.items.map((item) => (
                <ItemRow
                  key={item.id}
                  campaign={campaign}
                  item={item}
                  onActions={canChangeItems && item.status === 'active' && !item.delivery ? () => setItemInAction(item) : undefined}
                />
              ))}
            </ul>
          </Section>

          <Section title="Pagamentos">
            {order.payments.length === 0 ? (
              <p className="px-4 py-5 text-[15px] text-muted">Nenhum pagamento lançado.</p>
            ) : (
              <ul>
                {order.payments.map((payment) => (
                  <PaymentRow
                    key={payment.id}
                    payment={payment}
                    onVoid={can(user.role, 'payments:void') && !payment.voided ? () => setVoiding(payment) : undefined}
                  />
                ))}
              </ul>
            )}
          </Section>

          {order.note && (
            <Section title="Observação">
              <p className="px-4 py-4 text-[15px]">{order.note}</p>
            </Section>
          )}
          <p className="px-1 pb-4 text-[13px] text-muted">
            Anotado por {order.createdBy.name} em {formatDate(order.createdAt.slice(0, 10))}.
          </p>
        </div>
      </div>

      <ReceivePaymentSheet order={receiving ? order : null} onClose={() => setReceiving(false)} />
      <PromiseSheet order={promising ? order : null} onClose={() => setPromising(false)} />
      <ItemActionsSheet order={order} item={itemInAction} campaign={campaign} onClose={() => setItemInAction(null)} />
      <VoidPaymentSheet payment={voiding} onClose={() => setVoiding(null)} />
    </>
  );
}

function ItemRow({ campaign, item, onActions }: { campaign: Campaign; item: Item; onActions?: () => void }) {
  const inactive = item.status !== 'active';
  const label = itemLabel(campaign, item);
  return (
    <li className="flex min-h-[64px] items-center gap-3 border-b border-line py-2.5 pr-2 pl-4 last:border-0">
      <span
        aria-hidden
        className={`size-5 shrink-0 rounded-full ring-1 ring-black/10 ring-inset ${inactive ? 'opacity-40' : ''}`}
        style={{ backgroundColor: colorOf(campaign, item.colorId)?.hex }}
      />
      <span className="min-w-0 flex-1">
        <span className={`block text-[16px] font-semibold ${inactive ? 'text-muted line-through' : ''}`}>{label}</span>
        <span className="block text-[14px] text-muted">
          {[item.forWhom && `para ${item.forWhom}`, itemState(item)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className={`text-[16px] tabular ${inactive ? 'text-muted line-through' : ''}`}>{formatMoney(item.amountCents)}</span>
      {onActions ? (
        <button
          type="button"
          onClick={onActions}
          aria-label={`Ações da peça ${label}`}
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-fill active:bg-fill-strong"
        >
          <Ellipsis aria-hidden className="size-5" />
        </button>
      ) : (
        <span className="w-11 shrink-0" />
      )}
    </li>
  );
}

function itemState(item: Item): string {
  if (item.status === 'cancelled') return `cancelada${item.cancellation?.reason ? `: ${item.cancellation.reason}` : ''}`;
  if (item.status === 'transferred') return `repassada para ${item.transfer?.toPerson.name ?? 'outra pessoa'}`;
  if (item.delivery) return `entregue ${formatDayMonth(item.delivery.deliveredAt.slice(0, 10))}, retirou ${item.delivery.pickedUpBy}`;
  return 'para entregar';
}

function PaymentRow({ payment, onVoid }: { payment: Payment; onVoid?: () => void }) {
  const refund = payment.amountCents < 0;
  return (
    <li className="flex min-h-[64px] items-center gap-3 border-b border-line py-2.5 pr-2 pl-4 last:border-0">
      <span className="min-w-0 flex-1">
        <span className={`block text-[16px] font-semibold ${payment.voided ? 'text-muted line-through' : ''}`}>
          {refund ? 'Devolução' : METHOD_LABEL[payment.method]} · {formatDate(payment.paidOn)}
        </span>
        <span className="block text-[14px] text-muted">
          {payment.voided ? `desfeito por ${payment.voided.by.name}` : `recebido por ${payment.receivedBy.name}`}
        </span>
      </span>
      <span className={`text-[16px] font-semibold tabular ${payment.voided ? 'text-muted line-through' : refund ? 'text-danger' : 'text-success'}`}>
        {formatMoney(payment.amountCents)}
      </span>
      {onVoid ? (
        <Button variant="ghost" onClick={onVoid} className="shrink-0">
          Desfazer
        </Button>
      ) : (
        <span className="w-2 shrink-0" />
      )}
    </li>
  );
}

function VoidPaymentSheet({ payment, onClose }: { payment: Payment | null; onClose: () => void }) {
  const toast = useToast();
  const orderChanged = useOrderChanged();
  const [saving, setSaving] = useState(false);

  async function confirm() {
    if (!payment) return;
    setSaving(true);
    try {
      orderChanged(await paymentsApi.void(payment.id, null));
      toast('Pagamento desfeito');
      onClose();
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Não foi possível desfazer.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={payment !== null}
      onClose={onClose}
      title="Desfazer pagamento?"
      description={payment && `${formatMoney(payment.amountCents)} de ${formatDate(payment.paidOn)}. O lançamento fica no histórico, riscado.`}
    >
      <div className="space-y-2 pt-2 pb-2">
        <Button variant="danger" size="lg" fullWidth loading={saving} onClick={() => void confirm()}>
          Desfazer pagamento
        </Button>
        <Button variant="secondary" size="lg" fullWidth onClick={onClose}>
          Manter
        </Button>
      </div>
    </Sheet>
  );
}
