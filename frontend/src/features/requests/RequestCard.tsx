import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck, MessageCircle, Phone, UserRound, UserRoundPlus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../api/client';
import { orderRequestsApi } from '../../api/endpoints';
import { removePendingRequest, useOrderChanged } from '../../api/queries';
import { useIdempotencyKey } from '../../lib/useIdempotencyKey';
import type { Campaign, ConfirmedRequest, DuplicateMatch, OrderRequest } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Sheet } from '../../components/ui/Sheet';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { batchLabel, colorOf, itemLabel } from '../../lib/catalog';
import { formatDayMonth, formatSince, todayIso } from '../../lib/dates';
import { renderConfirmationMessage, whatsAppLink } from '../../lib/messages';
import { formatMoney, formatMoneyShort } from '../../lib/money';
import { formatPhone } from '../../lib/phone';
import { firstName } from '../../lib/text';

const NEW_PERSON = 'new';

/** Same phone is almost surely the same person; a similar name is only a hint. */
function defaultChoice(matches: DuplicateMatch[]): string {
  return matches.find((match) => match.reason === 'same_phone')?.id ?? NEW_PERSON;
}

interface RequestCardProps {
  campaign: Campaign;
  request: OrderRequest;
  onConfirmed: (result: ConfirmedRequest) => void;
}

export function RequestCard({ campaign, request, onConfirmed }: RequestCardProps) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const orderChanged = useOrderChanged();
  const [choice, setChoice] = useState(() => defaultChoice(request.matches));
  const [saving, setSaving] = useState(false);
  const [declining, setDeclining] = useState(false);
  const idempotency = useIdempotencyKey();
  const chosen = request.matches.find((match) => match.id === choice);
  const joinsOrder = chosen?.orders.some((order) => order.batchId === request.batch.id);

  async function confirm() {
    setSaving(true);
    try {
      const result = await orderRequestsApi.confirm(request.id, chosen?.id ?? null, idempotency.key);
      orderChanged(result.order);
      onConfirmed(result);
      removePendingRequest(queryClient, request.id);
    } catch (error) {
      setSaving(false);
      idempotency.renewAfter(error);
      toast(error instanceof ApiError ? error.message : 'Não foi possível confirmar. Tente de novo.', 'error');
    }
  }

  return (
    <article aria-labelledby={`request-${request.id}`} className="overflow-hidden rounded-2xl bg-surface">
      <header className="flex items-start gap-3 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <h2 id={`request-${request.id}`} className="text-[17px] leading-snug font-semibold break-words">
            {request.name}
          </h2>
          <p className="text-[14px] text-muted">
            {formatPhone(request.phone)} · {formatSince(request.createdAt)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[17px] font-semibold tabular">{formatMoneyShort(request.totalCents)}</p>
          <p className="font-mono text-[14px] tracking-wider text-muted" aria-label={`Código ${request.code.split('').join(' ')}`}>
            {request.code}
          </p>
        </div>
      </header>

      <ul className="mt-3 space-y-1.5 px-4" aria-label="Peças pedidas">
        {request.items.map((item, index) => (
          <li key={index} className="flex items-center gap-2.5 text-[15px]">
            <span
              aria-hidden
              className="size-4 shrink-0 rounded-full ring-1 ring-black/10 ring-inset"
              style={{ backgroundColor: colorOf(campaign, item.colorId)?.hex }}
            />
            <span className="min-w-0 flex-1">
              {itemLabel(campaign, item)}
              {item.forWhom && <span className="text-muted"> · para {item.forWhom}</span>}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 px-4 text-[14px] text-muted">
        {batchLabel(request.batch.number)}
        {request.batch.endsOn < todayIso() && <span className="text-warning"> · lote fechou em {formatDayMonth(request.batch.endsOn)}</span>}
      </p>

      {request.matches.length > 0 && (
        <fieldset className="mx-4 mt-4 rounded-2xl bg-fill/70 p-1">
          <legend className="sr-only">Quem é {request.name}?</legend>
          <p aria-hidden className="px-3 pt-2 pb-1 text-[14px] font-semibold text-muted">
            Já existe alguém parecido
          </p>
          {request.matches.map((match) => (
            <ChoiceRow
              key={match.id}
              name={`person-${request.id}`}
              value={match.id}
              checked={choice === match.id}
              onChange={setChoice}
              icon={match.reason === 'same_phone' ? <Phone aria-hidden className="size-5" /> : <UserRound aria-hidden className="size-5" />}
              title={`Juntar a ${match.name}`}
              detail={matchDetail(match, request.batch.id)}
            />
          ))}
          <ChoiceRow
            name={`person-${request.id}`}
            value={NEW_PERSON}
            checked={choice === NEW_PERSON}
            onChange={setChoice}
            icon={<UserRoundPlus aria-hidden className="size-5" />}
            title="Cadastrar como pessoa nova"
            detail={formatPhone(request.phone)}
          />
        </fieldset>
      )}
      {chosen && joinsOrder && (
        <p className="mx-4 mt-2 text-[14px] text-muted">
          As peças entram no pedido que {firstName(chosen.name)} já tem no {batchLabel(request.batch.number)}.
        </p>
      )}

      <div className="mt-4 grid grid-cols-[auto_1fr] gap-2 border-t border-line p-3">
        <Button variant="danger" onClick={() => setDeclining(true)} disabled={saving}>
          Recusar
        </Button>
        <Button loading={saving} onClick={() => void confirm()}>
          Confirmar {formatMoneyShort(request.totalCents)}
        </Button>
      </div>

      <DeclineSheet request={declining ? request : null} onClose={() => setDeclining(false)} />
    </article>
  );
}

function matchDetail(match: DuplicateMatch, batchId: string): string {
  const reason = match.reason === 'same_phone' ? 'mesmo telefone' : 'nome parecido';
  const hasOrder = match.orders.some((order) => order.batchId === batchId);
  return [reason, formatPhone(match.phone), hasOrder ? 'já tem pedido neste lote' : null].filter(Boolean).join(' · ');
}

function ChoiceRow({
  name,
  value,
  checked,
  onChange,
  icon,
  title,
  detail,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  icon: ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <label
      className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 transition-colors ${checked ? 'bg-surface shadow-raised' : ''}`}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} className="size-5 shrink-0 accent-[var(--app-brand)]" />
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-fill text-muted">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug font-semibold break-words">{title}</span>
        <span className="block text-[14px] text-muted">{detail}</span>
      </span>
    </label>
  );
}

/** After confirming: the reply on WhatsApp with value and Pix (RN-43). */
export function ConfirmedCard({ campaign, result }: { campaign: Campaign; result: ConfirmedRequest }) {
  const { request, order, finalOrder } = result;
  const phone = order.person.phone ?? request.phone;
  // The pieces may have joined an order the person already had: {valor} is that order's total (RN-43).
  const message = renderConfirmationMessage(campaign, { name: request.name, code: request.code, totalCents: finalOrder.totalCents });
  const joined = finalOrder.totalCents !== request.totalCents;

  return (
    <article className="rounded-2xl bg-success-soft p-4 motion-safe:animate-[item-in_260ms_var(--ease-out-ios)]">
      <p className="flex items-center gap-2 text-[17px] font-semibold text-success">
        <CircleCheck aria-hidden className="size-5 shrink-0" />
        Pedido de {firstName(order.person.name)} confirmado
      </p>
      <p className="mt-1 text-[14px] text-ink/80">
        {request.code} ·{' '}
        {joined
          ? `somado ao pedido que já existia, ${formatMoney(finalOrder.totalCents)} no total`
          : `${formatMoney(request.totalCents)} · agora está na cobrança`}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <a
          href={whatsAppLink(phone, message)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-success px-4 text-[16px] font-semibold text-white transition-transform active:scale-[0.97]"
        >
          <MessageCircle aria-hidden className="size-5" />
          Responder no WhatsApp
        </a>
        <Link
          to={`/pedidos/${order.id}`}
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-surface px-4 text-[16px] font-semibold text-brand dark:text-accent"
        >
          Ver pedido
        </Link>
      </div>
    </article>
  );
}

function DeclineSheet({ request, onClose }: { request: OrderRequest | null; onClose: () => void }) {
  return (
    <Sheet
      open={request !== null}
      onClose={onClose}
      title="Recusar este pedido?"
      description={request && `${request.name} · ${request.code}. Ele sai da fila e não entra na cobrança.`}
    >
      {request && <DeclineForm request={request} onDone={onClose} />}
    </Sheet>
  );
}

function DeclineForm({ request, onDone }: { request: OrderRequest; onDone: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  async function decline() {
    setSaving(true);
    try {
      await orderRequestsApi.decline(request.id, reason.trim() || null);
      removePendingRequest(queryClient, request.id);
      toast('Pedido recusado');
      onDone();
    } catch (error) {
      setSaving(false);
      toast(error instanceof ApiError ? error.message : 'Não foi possível recusar. Tente de novo.', 'error');
    }
  }

  return (
    <div className="space-y-4 pt-2 pb-2">
      <TextField
        label="Motivo (opcional)"
        maxLength={140}
        placeholder="Ex.: pedido repetido"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      <Button variant="danger" size="lg" fullWidth loading={saving} onClick={() => void decline()}>
        Recusar pedido
      </Button>
    </div>
  );
}
