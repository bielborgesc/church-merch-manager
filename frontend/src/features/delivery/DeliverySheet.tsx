import { useState } from 'react';
import { CircleAlert, Check, Undo2 } from 'lucide-react';
import { ApiError } from '../../api/client';
import { deliveriesApi } from '../../api/endpoints';
import { useOrderChanged } from '../../api/queries';
import type { Campaign, Item, OrderSummary } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Sheet } from '../../components/ui/Sheet';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { activeItems, colorOf, itemLabel } from '../../lib/catalog';
import { formatDayMonth } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { firstName, pluralize } from '../../lib/text';
import { useIdempotencyKey } from '../../lib/useIdempotencyKey';

interface DeliverySheetProps {
  order: OrderSummary | null;
  campaign: Campaign;
  onClose: () => void;
}

export function DeliverySheet({ order, campaign, onClose }: DeliverySheetProps) {
  return (
    <Sheet open={order !== null} onClose={onClose} title={order?.person.name ?? ''} description="Toque nas peças que a pessoa está levando.">
      {order && <DeliveryForm key={order.id} order={order} campaign={campaign} onDone={onClose} />}
    </Sheet>
  );
}

function DeliveryForm({ order, campaign, onDone }: { order: OrderSummary; campaign: Campaign; onDone: () => void }) {
  const toast = useToast();
  const orderChanged = useOrderChanged();
  const items = activeItems(order.items);
  const pending = items.filter((item) => !item.delivery);
  const delivered = items.filter((item) => item.delivery);
  const [selectedIds, setSelectedIds] = useState(() => new Set(pending.map((item) => item.id)));
  const [pickedUpBy, setPickedUpBy] = useState(order.person.name);
  const [saving, setSaving] = useState(false);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const idempotency = useIdempotencyKey();

  function toggle(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function deliver() {
    setSaving(true);
    try {
      orderChanged(await deliveriesApi.deliver(order.id, [...selectedIds], pickedUpBy.trim(), idempotency.key));
      toast(`${pluralize(selectedIds.size, 'peça entregue', 'peças entregues')} para ${firstName(pickedUpBy)}`);
      onDone();
    } catch (caught) {
      setSaving(false);
      idempotency.renewAfter(caught);
      setError(caught instanceof ApiError ? (caught.fields.pickedUpBy ?? caught.message) : 'Não foi possível salvar.');
    }
  }

  async function undo(item: Item) {
    setUndoingId(item.id);
    try {
      orderChanged(await deliveriesApi.undo(item.id));
      toast('Entrega desfeita');
      onDone();
    } catch {
      setUndoingId(null);
      setError('Não foi possível desfazer.');
    }
  }

  return (
    <div className="space-y-5 pt-2 pb-2">
      {order.totals.dueCents > 0 && (
        <p role="alert" className="flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-[15px] text-warning">
          <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            <strong className="font-semibold">Ainda falta pagar {formatMoney(order.totals.dueCents)}.</strong> Dá para entregar
            mesmo assim, mas combine o pagamento.
          </span>
        </p>
      )}

      {pending.length > 0 && (
        <ul className="space-y-2" aria-label="Peças para entregar">
          {pending.map((item) => {
            const selected = selectedIds.has(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  onClick={() => toggle(item.id)}
                  className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition-colors ${
                    selected ? 'border-brand bg-brand-soft dark:border-accent' : 'border-line bg-surface'
                  }`}
                >
                  <span
                    aria-hidden
                    className={`grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors ${
                      selected ? 'border-brand bg-brand text-on-brand dark:border-accent dark:bg-accent' : 'border-fill-strong'
                    }`}
                  >
                    {selected && <Check className="size-4" strokeWidth={3} />}
                  </span>
                  <ItemText campaign={campaign} item={item} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {delivered.length > 0 && (
        <div>
          <p className="mb-2 px-1 text-[15px] font-semibold text-muted">Já entregues</p>
          <ul className="overflow-hidden rounded-2xl bg-fill/60">
            {delivered.map((item) => (
              <li key={item.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
                <span className="min-w-0 flex-1">
                  <ItemText campaign={campaign} item={item} />
                  <span className="block text-[14px] text-muted">
                    {formatDayMonth(item.delivery!.deliveredAt.slice(0, 10))} · retirou {item.delivery!.pickedUpBy}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  loading={undoingId === item.id}
                  icon={<Undo2 aria-hidden className="size-4" />}
                  onClick={() => void undo(item)}
                >
                  Desfazer
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {pending.length > 0 && (
        <>
          <TextField
            label="Quem está retirando"
            autoCapitalize="words"
            autoComplete="off"
            maxLength={60}
            value={pickedUpBy}
            error={error}
            onChange={(event) => setPickedUpBy(event.target.value)}
          />
          <Button
            size="lg"
            fullWidth
            loading={saving}
            disabled={selectedIds.size === 0 || pickedUpBy.trim() === ''}
            onClick={() => void deliver()}
          >
            {selectedIds.size === 0 ? 'Escolha as peças' : `Entregar ${pluralize(selectedIds.size, 'peça', 'peças')}`}
          </Button>
        </>
      )}
    </div>
  );
}

function ItemText({ campaign, item }: { campaign: Campaign; item: Item }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      <span
        aria-hidden
        className="size-5 shrink-0 rounded-full ring-1 ring-black/10 ring-inset"
        style={{ backgroundColor: colorOf(campaign, item.colorId)?.hex }}
      />
      <span className="min-w-0">
        <span className="block text-[17px] font-semibold">{itemLabel(campaign, item)}</span>
        {item.forWhom && <span className="block text-[14px] text-muted">para {item.forWhom}</span>}
      </span>
    </span>
  );
}
