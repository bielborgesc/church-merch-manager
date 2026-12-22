import { useState, type ReactNode } from 'react';
import { ArrowRightLeft, ChevronRight, XCircle } from 'lucide-react';
import { ApiError } from '../../api/client';
import { ordersApi } from '../../api/endpoints';
import { useOrderChanged, usePeopleSearch } from '../../api/queries';
import type { Campaign, Item, OrderDetail, Person } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { SearchField } from '../../components/ui/SearchField';
import { Sheet } from '../../components/ui/Sheet';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { itemLabel } from '../../lib/catalog';
import { formatPhone } from '../../lib/phone';
import { firstName } from '../../lib/text';

interface ItemActionsSheetProps {
  order: OrderDetail;
  item: Item | null;
  campaign: Campaign;
  onClose: () => void;
}

type Mode = 'menu' | 'cancel' | 'transfer';

/** Cancel (RN-12) or pass an item on to someone else (RN-13). */
export function ItemActionsSheet({ order, item, campaign, onClose }: ItemActionsSheetProps) {
  const [mode, setMode] = useState<Mode>('menu');
  const close = () => {
    setMode('menu');
    onClose();
  };
  const titles: Record<Mode, string> = { menu: 'O que fazer com a peça?', cancel: 'Cancelar peça', transfer: 'Repassar para quem?' };

  return (
    <Sheet open={item !== null} onClose={close} title={titles[mode]} description={item && itemLabel(campaign, item)}>
      {item && mode === 'menu' && (
        <ul className="overflow-hidden rounded-2xl bg-fill/60">
          <MenuRow icon={<ArrowRightLeft aria-hidden className="size-5" />} label="Repassar para outra pessoa" onClick={() => setMode('transfer')} />
          <MenuRow icon={<XCircle aria-hidden className="size-5" />} label="Cancelar peça" danger onClick={() => setMode('cancel')} />
        </ul>
      )}
      {item && mode === 'cancel' && <CancelForm order={order} item={item} onDone={close} />}
      {item && mode === 'transfer' && <TransferForm order={order} item={item} onDone={close} />}
    </Sheet>
  );
}

function MenuRow({ icon, label, onClick, danger = false }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <li className="border-b border-line last:border-0">
      <button
        type="button"
        onClick={onClick}
        className={`flex min-h-14 w-full items-center gap-3 px-4 text-left text-[17px] font-semibold transition-colors hover:bg-fill active:bg-fill-strong ${danger ? 'text-danger' : ''}`}
      >
        {icon}
        <span className="flex-1">{label}</span>
        <ChevronRight aria-hidden className="size-5 text-muted" />
      </button>
    </li>
  );
}

function CancelForm({ order, item, onDone }: { order: OrderDetail; item: Item; onDone: () => void }) {
  const toast = useToast();
  const orderChanged = useOrderChanged();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  async function cancel() {
    setSaving(true);
    try {
      orderChanged(await ordersApi.cancelItem(item.id, reason.trim() || null));
      toast('Peça cancelada');
      onDone();
    } catch (caught) {
      setSaving(false);
      setError(caught instanceof ApiError ? caught.message : 'Não foi possível cancelar.');
    }
  }

  const paidNote = order.totals.paidCents > 0 ? ' Se já foi paga, o valor fica como crédito no pedido.' : '';

  return (
    <div className="space-y-4 pt-2 pb-2">
      <p className="text-[15px] text-muted">A peça sai do total e da grade, mas continua no histórico.{paidNote}</p>
      <TextField label="Motivo (opcional)" maxLength={140} placeholder="Ex.: desistiu" value={reason} error={error} onChange={(event) => setReason(event.target.value)} />
      <Button variant="danger" size="lg" fullWidth loading={saving} onClick={() => void cancel()}>
        Cancelar peça
      </Button>
    </div>
  );
}

function TransferForm({ order, item, onDone }: { order: OrderDetail; item: Item; onDone: () => void }) {
  const toast = useToast();
  const orderChanged = useOrderChanged();
  const [query, setQuery] = useState('');
  const people = usePeopleSearch(query);
  const [target, setTarget] = useState<Person | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const candidates = (people.data ?? []).filter((person) => person.id !== order.person.id);

  async function transfer() {
    if (!target) return;
    setSaving(true);
    try {
      const { from, to } = await ordersApi.transferItem(item.id, target.id);
      orderChanged(from, to);
      toast(`Peça repassada para ${firstName(target.name)}`);
      onDone();
    } catch (caught) {
      setSaving(false);
      setError(caught instanceof ApiError ? caught.message : 'Não foi possível repassar.');
    }
  }

  return (
    <div className="space-y-4 pt-2 pb-2">
      <p className="text-[15px] text-muted">
        A peça vai para o pedido da outra pessoa, com o mesmo valor. O que já foi pago continua no pedido de {firstName(order.person.name)}.
      </p>
      {target ? (
        <div className="flex items-center gap-3 rounded-2xl bg-brand-soft p-4">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[17px] font-semibold">{target.name}</span>
            <span className="block text-[14px] text-muted">{formatPhone(target.phone) || 'Sem telefone'}</span>
          </span>
          <Button variant="ghost" onClick={() => setTarget(null)}>
            Trocar
          </Button>
        </div>
      ) : (
        <>
          <SearchField label="Buscar pessoa" placeholder="Nome de quem vai ficar com a peça" value={query} onChange={setQuery} />
          {query.trim().length >= 2 && (
            <ul className="overflow-hidden rounded-2xl bg-fill/60">
              {candidates.length === 0 && !people.isFetching && (
                <li className="px-4 py-4 text-[15px] text-muted">Ninguém encontrado. Cadastre a pessoa em um novo pedido primeiro.</li>
              )}
              {candidates.slice(0, 6).map((person) => (
                <li key={person.id} className="border-b border-line last:border-0">
                  <button
                    type="button"
                    onClick={() => setTarget(person)}
                    className="flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left transition-colors hover:bg-fill active:bg-fill-strong"
                  >
                    <span className="text-[17px] font-semibold">{person.name}</span>
                    <span className="text-[14px] text-muted">{formatPhone(person.phone) || 'Sem telefone'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p role="alert" className="text-[15px] text-danger">{error}</p>}
      <Button size="lg" fullWidth disabled={!target} loading={saving} onClick={() => void transfer()}>
        {target ? `Repassar para ${firstName(target.name)}` : 'Escolha a pessoa'}
      </Button>
    </div>
  );
}
