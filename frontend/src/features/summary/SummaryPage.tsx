import { useState } from 'react';
import { Link } from 'react-router-dom';
import { can } from '../../auth/permissions';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FileDown, Inbox, Shirt, Sheet as SheetIcon } from 'lucide-react';
import { ordersApi } from '../../api/endpoints';
import { useCampaign, useSummary } from '../../api/queries';
import type { Campaign, Summary } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Section } from '../../components/ui/Section';
import { EmptyState, ErrorState, LoadingRows } from '../../components/ui/States';
import { useToast } from '../../components/ui/toastContext';
import { pluralize } from '../../lib/text';
import { formatMoney } from '../../lib/money';
import { ALL_BATCHES, BatchFilter } from '../orders/BatchFilter';
import { RemittanceSection } from './RemittanceSection';
import { SizeGrid } from './SizeGrid';

export function SummaryPage() {
  const campaign = useCampaign();
  const [batchFilter, setBatchFilter] = useState(ALL_BATCHES);
  const batchId = batchFilter === ALL_BATCHES ? null : batchFilter;
  const summary = useSummary(batchId);

  return (
    <div className="mx-auto max-w-5xl px-4 lg:px-10">
      <PageHeader
        title="Resumo"
        subtitle={campaign.data ? `${campaign.data.branding.organizationName} · ${campaign.data.name}` : ' '}
      />
      {campaign.data && <BatchFilter campaign={campaign.data} value={batchFilter} onChange={setBatchFilter} className="mt-4" />}

      <div className="mt-5">
        {summary.isPending || campaign.isPending ? (
          <LoadingRows rows={4} label="Carregando resumo" />
        ) : summary.isError ? (
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
        ) : campaign.isError ? (
          <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />
        ) : summary.data.items.sold === 0 ? (
          <EmptyState
            icon={<Shirt aria-hidden className="size-7" />}
            title="Nenhuma peça vendida"
            description={batchId ? 'Este lote ainda não tem pedidos.' : 'O resumo aparece assim que o primeiro pedido for anotado.'}
          />
        ) : (
          <SummaryContent campaign={campaign.data} summary={summary.data} batchId={batchId} />
        )}
      </div>
    </div>
  );
}

function SummaryContent({ campaign, summary, batchId }: { campaign: Campaign; summary: Summary; batchId: string | null }) {
  const batch = campaign.batches.find((row) => row.id === batchId);
  const paidShare = summary.money.soldCents > 0 ? Math.min(summary.money.paidCents / summary.money.soldCents, 1) : 0;
  const deliveredShare = summary.items.sold > 0 ? summary.items.delivered / summary.items.sold : 0;

  return (
    <div className="space-y-7">
      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Dinheiro" className="lg:col-span-1">
          <div className="p-4">
            <p className="text-[14px] text-muted">Arrecadado</p>
            <p className="font-display text-[40px] leading-none font-bold tabular">{formatMoney(summary.money.paidCents)}</p>
            <Meter share={paidShare} label="Parte arrecadada" />
            <dl className="mt-3 grid grid-cols-2 gap-2 text-[15px]">
              <div>
                <dt className="text-muted">Vendido</dt>
                <dd className="font-semibold tabular">{formatMoney(summary.money.soldCents)}</dd>
              </div>
              <div>
                <dt className="text-muted">Falta</dt>
                <dd className="font-semibold text-danger tabular">{formatMoney(summary.money.dueCents)}</dd>
              </div>
            </dl>
            {summary.money.creditCents > 0 && (
              <p className="mt-2 text-[14px] text-muted">Crédito a devolver ou acertar: {formatMoney(summary.money.creditCents)}</p>
            )}
          </div>
        </Section>

        <Section title="Pessoas">
          <dl className="grid grid-cols-3 divide-x divide-line">
            <PeopleCount label="Pagaram" value={summary.people.paid} tone="text-success" />
            <PeopleCount label="Parcial" value={summary.people.partial} tone="text-warning" />
            <PeopleCount label="Devendo" value={summary.people.unpaid} tone="text-danger" />
          </dl>
        </Section>

        <Section title="Peças">
          <div className="p-4">
            <p className="font-display text-[40px] leading-none font-bold tabular">
              {summary.items.sold}
              <span className="ml-1.5 font-sans text-[15px] font-normal text-muted">vendidas</span>
            </p>
            <Meter share={deliveredShare} label="Parte entregue" />
            <p className="mt-3 text-[15px] text-muted">
              <span className="font-semibold text-ink tabular">{summary.items.delivered}</span> entregues ·{' '}
              <span className="font-semibold text-ink tabular">{summary.items.sold - summary.items.delivered}</span> para entregar
            </p>
          </div>
        </Section>
      </div>

      {batch && summary.installments.length > 0 && <RemittanceSection batch={batch} summary={summary} />}

      {summary.pendingRequests.orders > 0 && <PendingRequestsNote pending={summary.pendingRequests} />}

      <section aria-labelledby="grid-title" className="space-y-3">
        <div className="flex items-end justify-between px-1">
          <h2 id="grid-title" className="font-display text-[24px] font-bold">
            Grade de camisetas
          </h2>
          <span className="text-[15px] text-muted tabular">{summary.grid.total} peças</span>
        </div>
        <SizeGrid campaign={campaign} rows={summary.grid.rows} kids={false} />
        <SizeGrid campaign={campaign} rows={summary.grid.rows} kids />
      </section>

      <Exports campaign={campaign} summary={summary} batchId={batchId} />
    </div>
  );
}

function Exports({ campaign, summary, batchId }: { campaign: Campaign; summary: Summary; batchId: string | null }) {
  const user = useCurrentUser();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<'pdf' | 'sheet' | null>(null);
  const batch = campaign.batches.find((row) => row.id === batchId);

  async function downloadPdf() {
    if (!batch) return;
    setBusy('pdf');
    try {
      // jsPDF is heavy: loaded only when someone asks for the file.
      const { generateSupplierOrderPdf } = await import('./supplierOrderPdf');
      await generateSupplierOrderPdf({ campaign, batch, rows: summary.grid.rows, responsible: user.name });
    } catch {
      toast('Não foi possível gerar o PDF.', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function downloadSheet() {
    setBusy('sheet');
    try {
      const filters = { batchId: batchId ?? undefined };
      const [orders, { exportSpreadsheet }] = await Promise.all([
        queryClient.fetchQuery({ queryKey: ['orders', filters], queryFn: () => ordersApi.list(filters) }),
        import('./exportSpreadsheet'),
      ]);
      await exportSpreadsheet(campaign, orders, summary, batch ? `${batch.number}lote` : 'todos');
    } catch {
      toast('Não foi possível gerar a planilha.', 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-2 pb-4 sm:grid-cols-2 lg:max-w-xl">
      <Button
        variant="secondary"
        size="lg"
        icon={<FileDown aria-hidden className="size-5" />}
        disabled={!batch}
        loading={busy === 'pdf'}
        onClick={() => void downloadPdf()}
      >
        Pedido ao fornecedor (PDF)
      </Button>
      <Button
        variant="secondary"
        size="lg"
        icon={<SheetIcon aria-hidden className="size-5" />}
        loading={busy === 'sheet'}
        onClick={() => void downloadSheet()}
      >
        Baixar planilha
      </Button>
      {!batch && <p className="px-1 text-[14px] text-muted sm:col-span-2">Para o PDF do fornecedor, escolha um lote acima.</p>}
    </div>
  );
}

function Meter({ share, label }: { share: number; label: string }) {
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      className="mt-3 h-2 overflow-hidden rounded-full bg-fill"
    >
      <div className="h-full rounded-full bg-success transition-[width] duration-500 ease-out" style={{ width: `${share * 100}%` }} />
    </div>
  );
}

function PeopleCount({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex flex-col-reverse px-2 py-4 text-center">
      <dt className="mt-1 text-[14px] text-muted">{label}</dt>
      <dd className={`font-display text-[40px] leading-none font-bold tabular ${tone}`}>{value}</dd>
    </div>
  );
}

/** RN-40: public orders still waiting stay out of every number above; shown apart. */
function PendingRequestsNote({ pending }: { pending: Summary['pendingRequests'] }) {
  const user = useCurrentUser();
  const text = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-fill text-muted">
        <Inbox aria-hidden className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold">{pluralize(pending.orders, 'pedido aguardando', 'pedidos aguardando')} confirmação</span>
        <span className="block text-[14px] text-muted">
          {pluralize(pending.items, 'peça', 'peças')} · {formatMoney(pending.totalCents)} · fora dos números acima
        </span>
      </span>
    </>
  );
  return can(user.role, 'requests:review') ? (
    <Link to="/pedidos/para-confirmar" className="flex min-h-[64px] items-center gap-3 rounded-2xl bg-surface px-4 py-3 transition-colors hover:bg-fill/60">
      {text}
      <ChevronRight aria-hidden className="size-5 text-muted/70" />
    </Link>
  ) : (
    <div className="flex min-h-[64px] items-center gap-3 rounded-2xl bg-surface px-4 py-3">{text}</div>
  );
}
