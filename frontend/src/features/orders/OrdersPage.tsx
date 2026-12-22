import { useDeferredValue, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ClipboardList, Inbox, Plus, SearchX } from 'lucide-react';
import { useCampaign, useOrders, usePendingRequests, pendingTotal } from '../../api/queries';
import type { OrderSummary } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { can } from '../../auth/permissions';
import { PageHeader } from '../../components/layout/PageHeader';
import { DueAmount } from '../../components/ui/DueAmount';
import { SearchField } from '../../components/ui/SearchField';
import { EmptyState, ErrorState, LoadingRows } from '../../components/ui/States';
import { activeItems, batchLabel } from '../../lib/catalog';
import { formatMoneyShort } from '../../lib/money';
import { formatPhone } from '../../lib/phone';
import { pluralize } from '../../lib/text';
import { ALL_BATCHES, BatchFilter } from './BatchFilter';

export function OrdersPage() {
  const user = useCurrentUser();
  const campaign = useCampaign();
  const [search, setSearch] = useState('');
  const [batchId, setBatchId] = useState(ALL_BATCHES);
  const deferredSearch = useDeferredValue(search.trim());
  const orders = useOrders({ search: deferredSearch || undefined, batchId: batchId === ALL_BATCHES ? undefined : batchId });
  const canCreate = can(user.role, 'orders:create');
  const filtering = deferredSearch !== '' || batchId !== ALL_BATCHES;

  return (
    <div className="mx-auto max-w-5xl px-4 lg:px-10">
      <PageHeader
        title="Pedidos"
        subtitle={orders.data?.length && !filtering ? `${pluralize(orders.data.length, 'pedido', 'pedidos')} em ${campaign.data?.name ?? ''}` : campaign.data?.name}
        trailing={
          canCreate && (
            <Link
              to="/pedidos/novo"
              className="hidden min-h-11 items-center gap-2 rounded-xl bg-brand px-4 font-semibold text-on-brand transition-transform hover:bg-brand-hover active:scale-[0.97] lg:inline-flex"
            >
              <Plus aria-hidden className="size-5" />
              Novo pedido
            </Link>
          )
        }
      />

      {can(user.role, 'requests:review') && <PendingRequestsLink />}

      <div className="sticky top-0 z-10 -mx-4 space-y-3 bg-bg/95 px-4 pt-4 pb-3 backdrop-blur-md lg:static lg:mx-0 lg:flex lg:items-center lg:gap-4 lg:space-y-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
        <SearchField
          label="Buscar pedido por nome"
          placeholder="Buscar por nome"
          value={search}
          onChange={setSearch}
          className="lg:w-80"
        />
        {campaign.data && <BatchFilter campaign={campaign.data} value={batchId} onChange={setBatchId} />}
      </div>

      <div className="mt-1">
        {orders.isPending ? (
          <LoadingRows label="Carregando pedidos" />
        ) : orders.isError ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
        ) : orders.data.length === 0 ? (
          filtering ? (
            <EmptyState
              icon={<SearchX aria-hidden className="size-7" />}
              title="Nenhum pedido encontrado"
              description="Confira a grafia ou procure em todos os lotes."
            />
          ) : (
            <EmptyState
              icon={<ClipboardList aria-hidden className="size-7" />}
              title="Nenhum pedido ainda"
              description="Os pedidos da campanha aparecem aqui assim que forem anotados."
            />
          )
        ) : (
          <OrderList orders={orders.data} />
        )}
      </div>

      {canCreate && (
        <Link
          to="/pedidos/novo"
          className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom,0px))] z-30 inline-flex h-14 items-center gap-2 rounded-full bg-brand pr-6 pl-5 text-[17px] font-semibold text-on-brand shadow-raised transition-transform active:scale-[0.96] lg:hidden"
        >
          <Plus aria-hidden className="size-6" />
          Novo pedido
        </Link>
      )}
    </div>
  );
}

function OrderList({ orders }: { orders: OrderSummary[] }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-surface">
      <div className="hidden grid-cols-[minmax(0,1fr)_9rem_6rem_7rem_8rem_1.5rem] gap-4 border-b border-line px-5 py-3 text-[13px] font-semibold text-muted lg:grid">
        <span>Nome</span>
        <span>Telefone</span>
        <span>Lote</span>
        <span className="text-right">Total</span>
        <span className="text-right">Situação</span>
      </div>
      <ul>
        {orders.map((order) => (
          <li key={order.id} className="border-b border-line last:border-0">
            <OrderRow order={order} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function OrderRow({ order }: { order: OrderSummary }) {
  const itemCount = activeItems(order.items).length;
  return (
    <Link
      to={`/pedidos/${order.id}`}
      className="grid min-h-[68px] grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-3 px-4 py-3 transition-colors hover:bg-fill/60 active:bg-fill lg:grid-cols-[minmax(0,1fr)_9rem_6rem_7rem_8rem_1.5rem] lg:gap-4 lg:px-5"
    >
      <span className="min-w-0">
        <span className="block truncate text-[17px] font-semibold">{order.person.name}</span>
        <span className="block truncate text-[14px] text-muted">
          {pluralize(itemCount, 'peça', 'peças')}
          <span className="lg:hidden"> · {batchLabel(order.batch.number)}</span>
          {order.promise && <span className={order.promise.overdue ? 'text-danger' : ''}> · promessa</span>}
        </span>
      </span>
      <span className="hidden text-[15px] text-muted tabular lg:block">{formatPhone(order.person.phone) || 'Sem telefone'}</span>
      <span className="hidden text-[15px] lg:block">{batchLabel(order.batch.number)}</span>
      <span className="hidden text-right text-[15px] tabular lg:block">{formatMoneyShort(order.totals.totalCents)}</span>
      <span className="flex justify-end">
        <DueAmount totals={order.totals} />
      </span>
      <ChevronRight aria-hidden className="size-5 text-muted/70" />
    </Link>
  );
}

/** Entry to the "Para confirmar" queue; only shows when something is waiting (RN-41). */
function PendingRequestsLink() {
  const pending = usePendingRequests(true);
  const count = pendingTotal(pending.data);
  if (count === 0) return null;
  return (
    <Link
      to="/pedidos/para-confirmar"
      className="mt-4 flex min-h-[60px] items-center gap-3 rounded-2xl bg-brand-soft px-4 py-3 transition-transform active:scale-[0.99]"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-on-brand">
        <Inbox aria-hidden className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold">Para confirmar</span>
        <span className="block text-[14px] text-muted">
          {pluralize(count, 'pedido feito', 'pedidos feitos')} pelo link
        </span>
      </span>
      <span className="grid h-7 min-w-7 place-items-center rounded-full bg-danger px-2 text-[15px] font-bold text-white tabular">{count}</span>
      <ChevronRight aria-hidden className="size-5 text-muted/70" />
    </Link>
  );
}
