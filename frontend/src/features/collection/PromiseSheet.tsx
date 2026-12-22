import { useState } from 'react';
import { ApiError } from '../../api/client';
import { ordersApi } from '../../api/endpoints';
import { useOrderChanged } from '../../api/queries';
import type { OrderSummary } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Sheet } from '../../components/ui/Sheet';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { addDays, formatDayMonth, formatWeekdayDate, nextWeekday, todayIso } from '../../lib/dates';
import { firstName } from '../../lib/text';

interface PromiseSheetProps {
  order: OrderSummary | null;
  onClose: () => void;
}

/** RN-21: "paga dia 20" becomes a date the collection list can sort and highlight. */
export function PromiseSheet({ order, onClose }: PromiseSheetProps) {
  return (
    <Sheet
      open={order !== null}
      onClose={onClose}
      title="Quando vai pagar?"
      description={order && `${firstName(order.person.name)} prometeu pagar em:`}
    >
      {order && <PromiseForm key={order.id} order={order} onDone={onClose} />}
    </Sheet>
  );
}

function PromiseForm({ order, onDone }: { order: OrderSummary; onDone: () => void }) {
  const toast = useToast();
  const orderChanged = useOrderChanged();
  const today = todayIso();
  const shortcuts = [
    { label: 'Amanhã', date: addDays(today, 1) },
    { label: 'Domingo', date: nextWeekday(today, 0) },
    { label: 'Em 1 semana', date: addDays(today, 7) },
    { label: 'Em 15 dias', date: addDays(today, 15) },
  ];
  // An overdue promise is not a valid default: the new date must be today or later.
  const [dueOn, setDueOn] = useState(order.promise && !order.promise.overdue ? order.promise.dueOn : '');
  const [note, setNote] = useState(order.promise?.note ?? '');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState<'save' | 'clear' | null>(null);

  async function save() {
    setSaving('save');
    try {
      orderChanged(await ordersApi.setPromise(order.id, dueOn, note.trim() || null));
      toast(`Lembrete para ${formatDayMonth(dueOn)} anotado`);
      onDone();
    } catch (caught) {
      setSaving(null);
      setError(caught instanceof ApiError ? (caught.fields.dueOn ?? caught.message) : 'Não foi possível salvar.');
    }
  }

  async function clear() {
    setSaving('clear');
    try {
      orderChanged(await ordersApi.clearPromise(order.id));
      toast('Promessa apagada');
      onDone();
    } catch {
      setSaving(null);
      setError('Não foi possível apagar.');
    }
  }

  return (
    <div className="space-y-5 pt-2 pb-2">
      <div role="radiogroup" aria-label="Atalhos de data" className="grid grid-cols-2 gap-2">
        {shortcuts.map((shortcut) => {
          const selected = dueOn === shortcut.date;
          return (
            <button
              key={shortcut.label}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => {
                setDueOn(shortcut.date);
                setError(undefined);
              }}
              className={`min-h-[60px] rounded-2xl border px-3 text-left transition-colors ${
                selected ? 'border-brand bg-brand text-on-brand' : 'border-line bg-surface'
              }`}
            >
              <span className="block text-[16px] font-semibold">{shortcut.label}</span>
              <span className="block text-[13px] opacity-80">{formatWeekdayDate(shortcut.date)}</span>
            </button>
          );
        })}
      </div>
      <TextField
        label="Ou escolha a data"
        type="date"
        min={today}
        value={dueOn}
        error={error}
        onChange={(event) => {
          setDueOn(event.target.value);
          setError(undefined);
        }}
      />
      <TextField
        label="Observação (opcional)"
        maxLength={140}
        placeholder="Ex.: paga quando receber"
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <Button size="lg" fullWidth disabled={!dueOn} loading={saving === 'save'} onClick={() => void save()}>
        {dueOn ? `Lembrar em ${formatDayMonth(dueOn)}` : 'Escolha uma data'}
      </Button>
      {order.promise && (
        <Button variant="ghost" fullWidth loading={saving === 'clear'} onClick={() => void clear()}>
          Apagar promessa
        </Button>
      )}
    </div>
  );
}
