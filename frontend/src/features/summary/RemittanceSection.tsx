import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Plus } from 'lucide-react';
import { ApiError } from '../../api/client';
import { remittancesApi } from '../../api/endpoints';
import { queryKeys } from '../../api/queries';
import type { Batch, InstallmentCoverage, Remittance, Summary } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { can } from '../../auth/permissions';
import { Button } from '../../components/ui/Button';
import { Section } from '../../components/ui/Section';
import { Sheet } from '../../components/ui/Sheet';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { batchLabel } from '../../lib/catalog';
import { formatDate, formatDayMonth, todayIso } from '../../lib/dates';
import { centsToInput, formatMoney, parseMoneyInput } from '../../lib/money';
import { useIdempotencyKey } from '../../lib/useIdempotencyKey';

/** RN-29: the batch installments owed to the supplier and what was already passed on. */
export function RemittanceSection({ batch, summary }: { batch: Batch; summary: Summary }) {
  const user = useCurrentUser();
  const [registering, setRegistering] = useState(false);
  const [voiding, setVoiding] = useState<Remittance | null>(null);
  const nextMissing = summary.installments.find((installment) => installment.status !== 'remitted')?.missingCents ?? 0;
  const canRegister = can(user.role, 'remittances:register');
  const canVoid = can(user.role, 'remittances:void');

  return (
    <Section
      title="Repasse ao fornecedor"
      trailing={
        canRegister && (
          <button
            type="button"
            onClick={() => setRegistering(true)}
            aria-label="Registrar repasse"
            className="-my-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-[15px] font-semibold text-brand dark:text-accent"
          >
            <Plus aria-hidden className="size-4" />
            Registrar
          </button>
        )
      }
    >
      <ul>
        {summary.installments.map((installment) => (
          <InstallmentRow key={installment.number} installment={installment} />
        ))}
      </ul>
      <div className="border-t border-line bg-fill/40 px-4 py-3 text-[15px]">
        <p className="text-muted">
          Já repassado: <span className="font-semibold text-ink tabular">{formatMoney(summary.money.remittedCents)}</span>
        </p>
        {summary.remittances.length > 0 && (
          <ul className="mt-2 space-y-1">
            {summary.remittances.map((remittance) => (
              <li key={remittance.id} className="flex min-h-11 items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className={`block tabular ${remittance.voided ? 'text-muted line-through' : 'font-semibold'}`}>
                    {formatMoney(remittance.amountCents)} em {formatDate(remittance.paidOn)}
                  </span>
                  {remittance.voided ? (
                    <span className="block text-[14px] text-muted">Desfeito</span>
                  ) : (
                    remittance.note && <span className="block truncate text-[14px] text-muted">{remittance.note}</span>
                  )}
                </span>
                {canVoid && !remittance.voided && (
                  <Button variant="ghost" onClick={() => setVoiding(remittance)}>
                    Desfazer
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <RegisterRemittanceSheet
        open={registering}
        batch={batch}
        suggestedCents={nextMissing}
        onClose={() => setRegistering(false)}
      />
      <VoidRemittanceSheet remittance={voiding} batchId={batch.id} onClose={() => setVoiding(null)} />
    </Section>
  );
}

function InstallmentRow({ installment }: { installment: InstallmentCoverage }) {
  return (
    <li className="flex min-h-[60px] items-center gap-3 border-b border-line px-4 py-3 last:border-0">
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold">{installment.number}ª parcela</span>
        <span className="block text-[14px] whitespace-nowrap text-muted tabular">
          {formatMoney(installment.amountCents)} · vence {formatDayMonth(installment.dueOn)}
        </span>
      </span>
      {installment.status === 'remitted' && (
        <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-success">
          <CircleCheck aria-hidden className="size-5" />
          Repassada
        </span>
      )}
      {installment.status === 'ready' && (
        <span className="shrink-0 text-[15px] font-semibold text-brand dark:text-accent">Pronta para repassar</span>
      )}
      {installment.status === 'short' && <span className="shrink-0 text-[15px] font-semibold text-danger">Falta arrecadar</span>}
    </li>
  );
}

function useSummaryChanged(batchId: string) {
  const queryClient = useQueryClient();
  return (summary: Summary) => {
    queryClient.setQueryData(queryKeys.summary(batchId), summary);
    void queryClient.invalidateQueries({ queryKey: ['summary'] });
  };
}

function RegisterRemittanceSheet({
  open,
  batch,
  suggestedCents,
  onClose,
}: {
  open: boolean;
  batch: Batch;
  suggestedCents: number;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Registrar repasse" description={`Dinheiro enviado ao fornecedor pelas peças do ${batchLabel(batch.number)}.`}>
      {open && <RemittanceForm batch={batch} suggestedCents={suggestedCents} onDone={onClose} />}
    </Sheet>
  );
}

function RemittanceForm({ batch, suggestedCents, onDone }: { batch: Batch; suggestedCents: number; onDone: () => void }) {
  const toast = useToast();
  const summaryChanged = useSummaryChanged(batch.id);
  const [amountText, setAmountText] = useState(suggestedCents > 0 ? centsToInput(suggestedCents) : '');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const idempotency = useIdempotencyKey();
  const amountCents = parseMoneyInput(amountText);
  const valid = amountCents !== null && amountCents > 0;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    setSaving(true);
    try {
      summaryChanged(await remittancesApi.create(batch.id, { amountCents, paidOn, note: note.trim() || null }, idempotency.key));
      toast(`Repasse de ${formatMoney(amountCents)} registrado`);
      onDone();
    } catch (caught) {
      setSaving(false);
      idempotency.renewAfter(caught);
      setError(caught instanceof ApiError ? (Object.values(caught.fields)[0] ?? caught.message) : 'Não foi possível salvar.');
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pt-2 pb-2">
      <TextField
        label="Valor repassado"
        prefix="R$"
        inputMode="decimal"
        autoComplete="off"
        value={amountText}
        error={error}
        onChange={(event) => {
          setAmountText(event.target.value);
          setError(undefined);
        }}
      />
      <TextField label="Data" type="date" max={todayIso()} value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
      <TextField label="Observação (opcional)" maxLength={140} placeholder="Ex.: comprovante na pasta" value={note} onChange={(event) => setNote(event.target.value)} />
      <Button type="submit" size="lg" fullWidth loading={saving} disabled={!valid}>
        {valid ? `Registrar ${formatMoney(amountCents)}` : 'Registrar'}
      </Button>
    </form>
  );
}

function VoidRemittanceSheet({ remittance, batchId, onClose }: { remittance: Remittance | null; batchId: string; onClose: () => void }) {
  const toast = useToast();
  const summaryChanged = useSummaryChanged(batchId);
  const [saving, setSaving] = useState(false);

  async function confirm() {
    if (!remittance) return;
    setSaving(true);
    try {
      summaryChanged(await remittancesApi.void(remittance.id, null));
      toast('Repasse desfeito');
      onClose();
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Não foi possível desfazer.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={remittance !== null}
      onClose={onClose}
      title="Desfazer repasse?"
      description={remittance && `${formatMoney(remittance.amountCents)} de ${formatDate(remittance.paidOn)}. Fica no histórico, riscado.`}
    >
      <div className="space-y-2 pt-2 pb-2">
        <Button variant="danger" size="lg" fullWidth loading={saving} onClick={() => void confirm()}>
          Desfazer repasse
        </Button>
        <Button variant="secondary" size="lg" fullWidth onClick={onClose}>
          Manter
        </Button>
      </div>
    </Sheet>
  );
}
