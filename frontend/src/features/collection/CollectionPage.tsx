import { useDeferredValue, useState } from 'react';
import { Link } from 'react-router-dom';
import { HandCoins, PartyPopper, SearchX, TriangleAlert } from 'lucide-react';
import { useCampaign, useOrders, useSummary } from '../../api/queries';
import type { Campaign, OrderFilters, OrderSummary } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { can } from '../../auth/permissions';
import { PageHeader } from '../../components/layout/PageHeader';
import { ChipGroup } from '../../components/ui/ChipGroup';
import { PromiseBadge } from '../../components/ui/PromiseBadge';
import { SearchField } from '../../components/ui/SearchField';
import { EmptyState, ErrorState, LoadingRows } from '../../components/ui/States';
import { formatMoney, formatMoneyShort } from '../../lib/money';
import { pluralize } from '../../lib/text';
import { CollectionSheet } from './CollectionSheet';
import { PromiseSheet } from './PromiseSheet';
import { ReceivePaymentSheet } from './ReceivePaymentSheet';
import { WhatsAppButton } from './WhatsAppButton';

type View = 'owing' | 'promises' | 'paid';

const VIEW_FILTERS: Record<View, OrderFilters> = {
  owing: { status: 'owing', sort: 'collection' },
  promises: { status: 'owing', hasPromise: true, sort: 'collection' },
  paid: { status: 'paid', sort: 'name' },
};

export function CollectionPage() {
  const user = useCurrentUser();
  const campaign = useCampaign();
  const summary = useSummary(null);
  const [view, setView] = useState<View>('owing');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search.trim());
  const orders = useOrders({ ...VIEW_FILTERS[view], search: deferredSearch || undefined });

  const [selected, setSelected] = useState<OrderSummary | null>(null);
  const [receiving, setReceiving] = useState<OrderSummary | null>(null);
  const [promising, setPromising] = useState<OrderSummary | null>(null);

  const owingPeople = summary.data ? summary.data.people.partial + summary.data.people.unpaid : null;

  return (
    <div className="mx-auto max-w-4xl px-4 lg:px-10">
      <PageHeader
        title="Cobrar"
        subtitle={
          summary.data && owingPeople !== null
            ? owingPeople === 0
              ? 'Ninguém devendo. Tudo recebido.'
              : `Falta receber ${formatMoney(summary.data.money.dueCents)} de ${pluralize(owingPeople, 'pessoa', 'pessoas')}`
            : ' '
        }
      />

      <div className="sticky top-0 z-10 -mx-4 space-y-3 bg-bg/95 px-4 pt-4 pb-3 backdrop-blur-md lg:static lg:mx-0 lg:flex lg:items-center lg:gap-4 lg:space-y-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none">
        <SearchField label="Buscar por nome" placeholder="Buscar por nome" value={search} onChange={setSearch} className="lg:w-80" />
        <ChipGroup<View>
          label="Mostrar"
          value={view}
          onChange={setView}
          options={[
            { value: 'owing', label: 'Devendo' },
            { value: 'promises', label: 'Promessas' },
            { value: 'paid', label: 'Pagos' },
          ]}
        />
      </div>

      {campaign.data && !campaign.data.pix && can(user.role, 'collection:message') && <MissingPixNotice />}

      <div className="mt-1">
        {orders.isPending || campaign.isPending ? (
          <LoadingRows label="Carregando cobranças" />
        ) : orders.isError ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
        ) : campaign.isError ? (
          <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />
        ) : orders.data.length === 0 ? (
          <CollectionEmpty view={view} searching={deferredSearch !== ''} />
        ) : (
          <ul className="overflow-hidden rounded-2xl bg-surface">
            {orders.data.map((order) => (
              <li key={order.id} className="border-b border-line last:border-0">
                <CollectionRow
                  order={order}
                  campaign={campaign.data}
                  onOpen={() => setSelected(order)}
                  onReceive={() => setReceiving(order)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {campaign.data && (
        <CollectionSheet
          order={selected}
          campaign={campaign.data}
          onClose={() => setSelected(null)}
          onReceive={(order) => {
            setSelected(null);
            setReceiving(order);
          }}
          onPromise={(order) => {
            setSelected(null);
            setPromising(order);
          }}
        />
      )}
      <ReceivePaymentSheet order={receiving} onClose={() => setReceiving(null)} />
      <PromiseSheet order={promising} onClose={() => setPromising(null)} />
    </div>
  );
}

function CollectionRow({
  order,
  campaign,
  onOpen,
  onReceive,
}: {
  order: OrderSummary;
  campaign: Campaign;
  onOpen: () => void;
  onReceive: () => void;
}) {
  const user = useCurrentUser();
  const owing = order.totals.dueCents > 0;

  return (
    <div className="flex items-center gap-2 py-2 pr-3 pl-1 lg:pr-4">
      <button
        type="button"
        onClick={onOpen}
        className="min-h-14 min-w-0 flex-1 rounded-xl px-3 py-1.5 text-left transition-colors hover:bg-fill/60 active:bg-fill"
      >
        <span className="line-clamp-2 text-[17px] leading-snug font-semibold break-words">{order.person.name}</span>
        <span className="block text-[15px] text-muted tabular">
          {owing ? (
            <>
              Falta <span className={`font-semibold ${order.totals.status === 'partial' ? 'text-warning' : 'text-danger'}`}>{formatMoneyShort(order.totals.dueCents)}</span>
              <span className="hidden sm:inline"> de {formatMoneyShort(order.totals.totalCents)}</span>
            </>
          ) : (
            `Pagou ${formatMoneyShort(order.totals.paidCents)}`
          )}
        </span>
        {order.promise && (
          <span className="mt-1.5 block">
            <PromiseBadge promise={order.promise} />
          </span>
        )}
      </button>
      {owing && can(user.role, 'collection:message') && <WhatsAppButton order={order} campaign={campaign} variant="icon" />}
      {owing && can(user.role, 'payments:register') && (
        <button
          type="button"
          onClick={onReceive}
          aria-label={`Recebi de ${order.person.name}`}
          className="min-h-11 shrink-0 rounded-full bg-brand px-4 text-[15px] font-semibold text-on-brand transition-transform hover:bg-brand-hover active:scale-[0.95]"
        >
          Recebi
        </button>
      )}
    </div>
  );
}

/** RN-20: without a Pix key the WhatsApp message still goes, only without the Pix part. */
function MissingPixNotice() {
  const user = useCurrentUser();
  return (
    <div role="status" className="mb-3 flex items-start gap-3 rounded-2xl bg-warning-soft px-4 py-3 text-[15px]">
      <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />
      <p className="min-w-0">
        <span className="font-semibold">A mensagem vai sem chave Pix.</span>{' '}
        {can(user.role, 'campaign:configure') ? (
          <Link to="/mais/campanha" className="font-semibold text-brand underline-offset-2 hover:underline dark:text-accent">
            Cadastrar chave
          </Link>
        ) : (
          <span className="text-muted">Peça ao administrador para cadastrar a chave.</span>
        )}
      </p>
    </div>
  );
}

function CollectionEmpty({ view, searching }: { view: View; searching: boolean }) {
  if (searching) {
    return <EmptyState icon={<SearchX aria-hidden className="size-7" />} title="Ninguém com esse nome" description="Confira a grafia." />;
  }
  if (view === 'owing') {
    return (
      <EmptyState
        icon={<PartyPopper aria-hidden className="size-7" />}
        title="Ninguém devendo"
        description="Todos os pedidos estão pagos."
      />
    );
  }
  if (view === 'promises') {
    return (
      <EmptyState
        icon={<HandCoins aria-hidden className="size-7" />}
        title="Nenhuma promessa"
        description="Quando alguém disser “pago dia 20”, anote na cobrança da pessoa."
      />
    );
  }
  return <EmptyState icon={<HandCoins aria-hidden className="size-7" />} title="Nenhum pedido pago ainda" />;
}
