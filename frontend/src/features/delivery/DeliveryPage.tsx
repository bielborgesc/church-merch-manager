import { useDeferredValue, useState } from 'react';
import { ChevronRight, PackageCheck, SearchX } from 'lucide-react';
import { useCampaign, useOrders } from '../../api/queries';
import type { OrderSummary } from '../../api/types';
import { PageHeader } from '../../components/layout/PageHeader';
import { ChipGroup } from '../../components/ui/ChipGroup';
import { SearchField } from '../../components/ui/SearchField';
import { EmptyState, ErrorState, LoadingRows } from '../../components/ui/States';
import { activeItems, batchLabel, pendingDeliveryItems } from '../../lib/catalog';
import { formatMoneyShort } from '../../lib/money';
import { pluralize } from '../../lib/text';
import { DeliverySheet } from './DeliverySheet';

type View = 'pending' | 'done';

export function DeliveryPage() {
  const campaign = useCampaign();
  const [search, setSearch] = useState('');
  const [view, setView] = useState<View>('pending');
  const deferredSearch = useDeferredValue(search.trim());
  const orders = useOrders({ search: deferredSearch || undefined, pendingDelivery: view === 'pending' ? true : undefined });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const visible =
    view === 'done'
      ? orders.data?.filter((order) => activeItems(order.items).some((item) => item.delivery))
      : orders.data;
  // Keep the sheet in sync with the list after a delivery changes the order.
  const selected = orders.data?.find((order) => order.id === selectedId) ?? null;
  const pendingCount = view === 'pending' && !deferredSearch ? orders.data?.reduce((sum, order) => sum + pendingDeliveryItems(order.items).length, 0) : undefined;

  return (
    <div className="mx-auto max-w-3xl px-4 lg:px-10">
      <PageHeader
        title="Entregar"
        subtitle={pendingCount === undefined ? ' ' : pendingCount === 0 ? 'Tudo entregue.' : `${pluralize(pendingCount, 'peça', 'peças')} para entregar`}
      />

      <div className="sticky top-0 z-10 -mx-4 space-y-3 bg-bg/95 px-4 pt-4 pb-3 backdrop-blur-md lg:static lg:mx-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
        <SearchField
          label="Quem veio buscar?"
          placeholder="Quem veio buscar?"
          value={search}
          onChange={setSearch}
          className="[&_input]:h-14 [&_input]:text-[18px]"
        />
        <ChipGroup<View>
          label="Mostrar"
          value={view}
          onChange={setView}
          options={[
            { value: 'pending', label: 'Para entregar' },
            { value: 'done', label: 'Já entregues' },
          ]}
        />
      </div>

      <div className="mt-1">
        {orders.isPending || campaign.isPending ? (
          <LoadingRows label="Carregando entregas" />
        ) : orders.isError ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
        ) : campaign.isError ? (
          <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />
        ) : !visible || visible.length === 0 ? (
          deferredSearch ? (
            <EmptyState
              icon={<SearchX aria-hidden className="size-7" />}
              title="Ninguém com esse nome"
              description="Tente o nome de quem fez o pedido ou de quem vai vestir."
            />
          ) : (
            <EmptyState
              icon={<PackageCheck aria-hidden className="size-7" />}
              title={view === 'pending' ? 'Nada para entregar' : 'Nenhuma entrega ainda'}
              description={view === 'pending' ? 'Todas as peças já foram retiradas.' : undefined}
            />
          )
        ) : (
          <ul className="overflow-hidden rounded-2xl bg-surface">
            {visible.map((order) => (
              <li key={order.id} className="border-b border-line last:border-0">
                <DeliveryRow order={order} onOpen={() => setSelectedId(order.id)} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {campaign.data && <DeliverySheet order={selected} campaign={campaign.data} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

function DeliveryRow({ order, onOpen }: { order: OrderSummary; onOpen: () => void }) {
  const items = activeItems(order.items);
  const pending = pendingDeliveryItems(order.items).length;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-[72px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-fill/60 active:bg-fill"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="min-w-0 truncate text-[17px] font-semibold">{order.person.name}</span>
          {order.totals.dueCents > 0 && (
            <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-[13px] font-semibold text-warning tabular">
              deve {formatMoneyShort(order.totals.dueCents)}
            </span>
          )}
        </span>
        <span className="block text-[15px] text-muted">
          {deliveryProgress(pending, items.length)} · {batchLabel(order.batch.number)}
        </span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted/70" />
    </button>
  );
}

function deliveryProgress(pending: number, total: number): string {
  if (pending === 0) return pluralize(total, 'peça entregue', 'peças entregues');
  if (pending === total) return `${pluralize(total, 'peça', 'peças')} para retirar`;
  return `${pending} de ${total} peças para retirar`;
}
