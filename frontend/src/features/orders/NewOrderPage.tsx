import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, History, Info } from 'lucide-react';
import { ApiError } from '../../api/client';
import { ordersApi, peopleApi } from '../../api/endpoints';
import { useCampaign, useOrderChanged } from '../../api/queries';
import type { Campaign, DuplicateMatch, NewItem, Person } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { ChipGroup } from '../../components/ui/ChipGroup';
import { Sheet } from '../../components/ui/Sheet';
import { ErrorState } from '../../components/ui/States';
import { useToast } from '../../components/ui/toastContext';
import { batchLabel, priceFor } from '../../lib/catalog';
import { formatDayMonth } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { isValidPhone, phoneDigits } from '../../lib/phone';
import { firstName, pluralize } from '../../lib/text';
import { useIdempotencyKey } from '../../lib/useIdempotencyKey';
import { DraftItems } from './DraftItems';
import { DuplicateSheet } from './DuplicateSheet';
import { ItemPicker } from './ItemPicker';
import { discardNewOrderDraft, loadNewOrderDraft, saveNewOrderDraft } from './newOrderDraft';
import { PersonPicker, type PersonChoice } from './PersonPicker';

/** "Adicionar peças" on an order opens this page with the person already chosen. */
export interface NewOrderLocationState {
  person?: Person;
}

export function NewOrderPage() {
  const campaign = useCampaign();

  if (campaign.isPending) return <div role="status" aria-label="Carregando" className="min-h-dvh" />;
  if (campaign.isError) return <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />;
  return <NewOrderForm campaign={campaign.data} />;
}

function NewOrderForm({ campaign }: { campaign: Campaign }) {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const orderChanged = useOrderChanged();
  const initialPerson = (location.state as NewOrderLocationState | null)?.person;
  const defaultBatchId = campaign.currentBatchId ?? (user.role === 'admin' ? campaign.batches[0]?.id : undefined);
  // "Adicionar peças" starts a fresh order for that person; otherwise pick up an unsaved draft.
  const [restored] = useState(() => (initialPerson ? null : loadNewOrderDraft(campaign)));

  const [person, setPerson] = useState<PersonChoice | null>(
    initialPerson ? { kind: 'existing', person: initialPerson } : (restored?.person ?? null),
  );
  const [batchId, setBatchId] = useState(restored?.batchId ?? defaultBatchId);
  const [items, setItems] = useState<NewItem[]>(restored?.items ?? []);
  const [showRestored, setShowRestored] = useState(restored !== null);
  const [phoneError, setPhoneError] = useState<string>();
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const personKey = useIdempotencyKey();
  const orderKey = useIdempotencyKey();

  useEffect(() => {
    saveNewOrderDraft({ person, batchId, items });
  }, [person, batchId, items]);

  const batch = campaign.batches.find((row) => row.id === batchId);
  const totalCents = batch ? items.reduce((sum, item) => sum + priceFor(batch, item.garmentTypeId), 0) : 0;
  const existingOrder =
    person?.kind === 'existing' ? person.person.orders.find((order) => order.batchId === batchId) : undefined;
  const ready = Boolean(person && batch && items.length > 0 && (person.kind === 'existing' || person.name.trim().length >= 3));

  function leave() {
    if (items.length > 0) setConfirmingDiscard(true);
    else discardAndLeave();
  }

  function discardAndLeave() {
    discardNewOrderDraft();
    navigate(-1);
  }

  function discardDraft() {
    setPerson(null);
    setBatchId(defaultBatchId);
    setItems([]);
    setShowRestored(false);
    discardNewOrderDraft();
  }

  /** Once created, the person is the chosen one: a retry after a failed order does not create them again. */
  async function createPerson(name: string, phone: string | null, confirmDuplicate: boolean): Promise<Person> {
    try {
      const created = await peopleApi.create({ name, phone, confirmDuplicate }, personKey.key);
      setPerson({ kind: 'existing', person: created });
      return created;
    } catch (error) {
      personKey.renewAfter(error);
      throw error;
    }
  }

  async function saveOrder(personId: string) {
    let order;
    try {
      order = await ordersApi.create(
        {
          personId,
          batchId: batchId ?? null,
          note: null,
          items: items.map((item) => ({ ...item, forWhom: item.forWhom?.trim() || null })),
        },
        orderKey.key,
      );
    } catch (error) {
      orderKey.renewAfter(error);
      throw error;
    }
    discardNewOrderDraft();
    orderChanged(order);
    toast(existingOrder ? 'Peças adicionadas ao pedido' : 'Pedido salvo');
    navigate(`/pedidos/${order.id}`, { replace: true });
  }

  async function run(action: () => Promise<void>) {
    setSaving(true);
    try {
      await action();
    } catch (error) {
      setSaving(false);
      if (error instanceof ApiError && error.code === 'POSSIBLE_DUPLICATE') {
        setDuplicates((error.details as { matches: DuplicateMatch[] }).matches);
        return;
      }
      if (error instanceof ApiError && error.fields.phone) {
        setPhoneError(error.fields.phone);
        return;
      }
      toast(error instanceof ApiError ? error.message : 'Não foi possível salvar. Tente de novo.', 'error');
    }
  }

  function handleSave() {
    if (!person) return;
    if (person.kind === 'existing') {
      void run(() => saveOrder(person.person.id));
      return;
    }
    const digits = phoneDigits(person.phone);
    if (digits && !isValidPhone(digits)) {
      setPhoneError('Confira o número: precisa ter DDD e 10 ou 11 dígitos.');
      return;
    }
    setPhoneError(undefined);
    void run(async () => {
      const created = await createPerson(person.name, digits || null, false);
      await saveOrder(created.id);
    });
  }

  function createAnyway() {
    if (person?.kind !== 'new') return;
    void run(async () => {
      const created = await createPerson(person.name, phoneDigits(person.phone) || null, true);
      setDuplicates([]);
      await saveOrder(created.id);
    });
  }

  function chooseExisting(match: DuplicateMatch) {
    setDuplicates([]);
    setPerson({ kind: 'existing', person: match });
  }

  const summary = (
    <div aria-live="polite">
      <p className="text-[15px] text-muted">{items.length === 0 ? 'Nenhuma peça' : pluralize(items.length, 'peça', 'peças')}</p>
      <p className="font-display text-[28px] leading-none font-bold tabular">{formatMoney(totalCents)}</p>
    </div>
  );

  const saveLabel = existingOrder ? 'Adicionar peças' : 'Salvar pedido';

  return (
    <div className="min-h-dvh pb-[calc(112px+env(safe-area-inset-bottom,0px))] lg:pb-12">
      <header className="sticky top-0 z-20 border-b border-line bg-bar pt-safe backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-2 lg:px-8">
          <button
            type="button"
            onClick={leave}
            className="flex min-h-11 items-center gap-0.5 rounded-xl pr-3 pl-1 text-[17px] font-medium text-brand dark:text-accent"
          >
            <ChevronLeft aria-hidden className="size-6" />
            Voltar
          </button>
          <h1 className="flex-1 truncate pr-20 text-center text-[17px] font-semibold lg:pr-24">Novo pedido</h1>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 pt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10 lg:px-8 lg:pt-8">
        <div className="space-y-8">
          {showRestored && (
            <div role="status" className="flex items-center gap-3 rounded-2xl bg-brand-soft py-2 pr-2 pl-4">
              <History aria-hidden className="size-5 shrink-0 text-brand dark:text-accent" />
              <p className="min-w-0 flex-1 text-[15px]">Rascunho recuperado</p>
              <button
                type="button"
                onClick={discardDraft}
                className="min-h-11 shrink-0 rounded-xl px-3 text-[15px] font-semibold text-danger transition-colors active:bg-danger-soft"
              >
                Descartar rascunho
              </button>
            </div>
          )}

          <section aria-labelledby="who">
            <h2 id="who" className="mb-3 font-display text-[24px] font-bold">
              Quem está pedindo?
            </h2>
            <PersonPicker campaign={campaign} value={person} onChange={setPerson} phoneError={phoneError} />
          </section>

          <BatchChoice campaign={campaign} isAdmin={user.role === 'admin'} batchId={batchId} onChange={setBatchId} />

          {existingOrder && person?.kind === 'existing' && batch && (
            <p className="flex gap-3 rounded-2xl bg-brand-soft p-4 text-[15px] text-ink">
              <Info aria-hidden className="mt-0.5 size-5 shrink-0 text-brand dark:text-accent" />
              {firstName(person.person.name)} já tem pedido no {batchLabel(batch.number)}. As peças novas entram nele.
            </p>
          )}

          {batch && (
            <section aria-labelledby="items">
              <h2 id="items" className="mb-3 font-display text-[24px] font-bold">
                Quais peças?
              </h2>
              <ItemPicker campaign={campaign} batch={batch} items={items} onAdd={(item) => setItems((current) => [...current, item])} />
            </section>
          )}

          {batch && (
            <section aria-labelledby="chosen" className="lg:hidden">
              <h2 id="chosen" className="mb-3 px-1 text-[15px] font-semibold text-muted">
                Peças do pedido
              </h2>
              <DraftItems
                campaign={campaign}
                batch={batch}
                items={items}
                onChange={(index, item) => setItems((current) => current.map((row, i) => (i === index ? item : row)))}
                onRemove={(index) => setItems((current) => current.filter((_, i) => i !== index))}
              />
            </section>
          )}
        </div>

        {/* Desktop: the order builds up on the right, always visible. */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-4">
            <h2 className="px-1 text-[15px] font-semibold text-muted">Peças do pedido</h2>
            {batch && (
              <DraftItems
                campaign={campaign}
                batch={batch}
                items={items}
                onChange={(index, item) => setItems((current) => current.map((row, i) => (i === index ? item : row)))}
                onRemove={(index) => setItems((current) => current.filter((_, i) => i !== index))}
              />
            )}
            <div className="rounded-2xl bg-surface p-5">
              {summary}
              <Button size="lg" fullWidth className="mt-4" disabled={!ready} loading={saving} onClick={handleSave}>
                {saveLabel}
              </Button>
              {!person && <p className="mt-2 text-center text-[14px] text-muted">Escolha quem está pedindo.</p>}
            </div>
          </div>
        </aside>
      </div>

      {/* Phone: total and the main action stay under the thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bar pb-safe backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-lg items-center gap-4 px-4 py-3">
          <div className="min-w-0 flex-1">{summary}</div>
          <Button size="lg" disabled={!ready} loading={saving} onClick={handleSave} className="shrink-0">
            {saveLabel}
          </Button>
        </div>
      </div>

      <DuplicateSheet
        matches={duplicates}
        typedName={person?.kind === 'new' ? person.name.trim() : ''}
        saving={saving}
        onUseExisting={chooseExisting}
        onCreateAnyway={createAnyway}
        onClose={() => setDuplicates([])}
      />

      <Sheet
        open={confirmingDiscard}
        onClose={() => setConfirmingDiscard(false)}
        title="Descartar este pedido?"
        description={`${pluralize(items.length, 'peça escolhida vai', 'peças escolhidas vão')} ser perdida${items.length === 1 ? '' : 's'}.`}
      >
        <div className="space-y-2 pt-2 pb-2">
          <Button variant="danger" size="lg" fullWidth onClick={discardAndLeave}>
            Descartar
          </Button>
          <Button variant="secondary" size="lg" fullWidth onClick={() => setConfirmingDiscard(false)}>
            Continuar editando
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function BatchChoice({
  campaign,
  isAdmin,
  batchId,
  onChange,
}: {
  campaign: Campaign;
  isAdmin: boolean;
  batchId: string | undefined;
  onChange: (batchId: string) => void;
}) {
  const batch = campaign.batches.find((row) => row.id === batchId);

  if (!batch) {
    return (
      <p className="rounded-2xl bg-warning-soft p-4 text-[15px] text-warning">
        Nenhum lote está aberto hoje. Peça para a administração abrir um lote ou lançar o pedido.
      </p>
    );
  }

  if (!isAdmin) {
    return (
      <p className="px-1 text-[15px] text-muted">
        {batchLabel(batch.number)} · aberto até {formatDayMonth(batch.endsOn)}
      </p>
    );
  }

  return (
    <section aria-labelledby="batch">
      <h2 id="batch" className="mb-2 px-1 text-[15px] font-semibold text-muted">
        Lote {batch.id === campaign.currentBatchId ? '(atual)' : '(fora do prazo)'}
      </h2>
      <ChipGroup
        label="Lote"
        value={batch.id}
        onChange={onChange}
        options={campaign.batches.map((row) => ({
          value: row.id,
          label: `${batchLabel(row.number)}${row.id === campaign.currentBatchId ? ' · atual' : ''}`,
        }))}
      />
    </section>
  );
}
