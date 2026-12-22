import { useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { paymentsApi } from '../../api/endpoints';
import { useOrderChanged } from '../../api/queries';
import type { OrderSummary, PaymentMethod } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { ChipGroup } from '../../components/ui/ChipGroup';
import { Sheet } from '../../components/ui/Sheet';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { formatDate, todayIso } from '../../lib/dates';
import { centsToInput, formatMoney, parseMoneyInput } from '../../lib/money';
import { firstName } from '../../lib/text';
import { useIdempotencyKey } from '../../lib/useIdempotencyKey';

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'pix', label: 'Pix' },
  { value: 'cash', label: 'Dinheiro' },
  { value: 'card', label: 'Cartão' },
  { value: 'other', label: 'Outro' },
];

interface ReceivePaymentSheetProps {
  order: OrderSummary | null;
  onClose: () => void;
}

/** "Recebi": the amount due comes filled in (RN-19); one tap confirms the usual case. */
export function ReceivePaymentSheet({ order, onClose }: ReceivePaymentSheetProps) {
  return (
    <Sheet
      open={order !== null}
      onClose={onClose}
      title={order ? `Recebi de ${firstName(order.person.name)}` : ''}
      description={order && `Falta ${formatMoney(order.totals.dueCents)} de ${formatMoney(order.totals.totalCents)}`}
    >
      {order && <ReceivePaymentForm key={order.id} order={order} onDone={onClose} />}
    </Sheet>
  );
}

function ReceivePaymentForm({ order, onDone }: { order: OrderSummary; onDone: () => void }) {
  const toast = useToast();
  const orderChanged = useOrderChanged();
  const [amountText, setAmountText] = useState(centsToInput(order.totals.dueCents));
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [editingDate, setEditingDate] = useState(false);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  // RN-19: paying more than is due becomes credit; asked once, so a typo does not slip through.
  const [confirmingExtra, setConfirmingExtra] = useState(false);
  const idempotency = useIdempotencyKey();
  const amountInput = useRef<HTMLInputElement>(null);

  const amountCents = parseMoneyInput(amountText);
  const extraCents = amountCents !== null ? amountCents - order.totals.dueCents : 0;
  const valid = amountCents !== null && amountCents > 0;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid) {
      setError('Digite o valor recebido.');
      return;
    }
    if (extraCents > 0 && !confirmingExtra) {
      setConfirmingExtra(true);
      return;
    }
    setSaving(true);
    try {
      const updated = await paymentsApi.create(order.id, { amountCents, paidOn, method, note: null }, idempotency.key);
      orderChanged(updated);
      toast(`${formatMoney(amountCents)} recebido de ${firstName(order.person.name)}`);
      onDone();
    } catch (caught) {
      setSaving(false);
      setConfirmingExtra(false);
      idempotency.renewAfter(caught);
      setError(caught instanceof ApiError ? (caught.fields.amountCents ?? caught.fields.paidOn ?? caught.message) : 'Não foi possível salvar.');
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pt-2 pb-2">
      <TextField
        ref={amountInput}
        label="Valor recebido"
        prefix="R$"
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        value={amountText}
        error={error}
        hint={extraCents > 0 && !confirmingExtra ? `${formatMoney(extraCents)} a mais que o devido. Vai ficar como crédito.` : undefined}
        onChange={(event) => {
          setAmountText(event.target.value);
          setError(undefined);
          setConfirmingExtra(false);
        }}
        className="[&_input]:text-[22px] [&_input]:font-semibold [&_input]:tabular-nums"
      />

      <div>
        <p className="mb-2 text-[15px] font-medium">Como pagou</p>
        <ChipGroup label="Forma de pagamento" options={METHODS} value={method} onChange={setMethod} />
      </div>

      {editingDate ? (
        <TextField
          label="Data do pagamento"
          type="date"
          max={todayIso()}
          value={paidOn}
          onChange={(event) => setPaidOn(event.target.value)}
        />
      ) : (
        <p className="flex items-center justify-between text-[15px]">
          <span className="text-muted">Data: {paidOn === todayIso() ? 'hoje' : formatDate(paidOn)}</span>
          <button
            type="button"
            onClick={() => setEditingDate(true)}
            className="min-h-11 rounded-xl px-3 font-semibold text-brand dark:text-accent"
          >
            Foi em outro dia
          </button>
        </p>
      )}

      {confirmingExtra ? (
        <div className="rounded-2xl bg-warning-soft p-4">
          <p role="alert" className="text-[16px] leading-snug font-semibold text-ink">
            {formatMoney(extraCents)} a mais vira crédito. Confirmar?
          </p>
          <p className="mt-1 text-[14px] text-muted">
            Falta {formatMoney(order.totals.dueCents)}. O que passar fica guardado para {firstName(order.person.name)}.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant="secondary" size="lg" onClick={() => {
                setConfirmingExtra(false);
                amountInput.current?.select();
              }}
              disabled={saving}>
              Corrigir
            </Button>
            <Button type="submit" size="lg" loading={saving} autoFocus>
              Confirmar
            </Button>
          </div>
        </div>
      ) : (
        <Button type="submit" size="lg" fullWidth loading={saving} disabled={!valid}>
          {valid ? `Confirmar ${formatMoney(amountCents)}` : 'Confirmar'}
        </Button>
      )}
    </form>
  );
}
