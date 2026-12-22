import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { CircleAlert } from 'lucide-react';
import { ApiError } from '../../api/client';
import { publicApi } from '../../api/endpoints';
import type { NewItem, PublicCampaign, SelfOrderReceipt } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { batchLabel, priceFor } from '../../lib/catalog';
import { formatDayMonth } from '../../lib/dates';
import { formatMoney } from '../../lib/money';
import { isValidPhone, phoneDigits } from '../../lib/phone';
import { pluralize } from '../../lib/text';
import { useIdempotencyKey } from '../../lib/useIdempotencyKey';
import { DraftItems } from '../orders/DraftItems';
import { ItemPicker } from '../orders/ItemPicker';
import { AntiBotCheck } from './AntiBotCheck';
import { BrandHeader } from './SelfOrderPage';

type Field = 'name' | 'phone' | 'items' | 'consent';

interface SelfOrderFormProps {
  campaign: PublicCampaign;
  batch: NonNullable<PublicCampaign['batch']>;
  onSent: (receipt: SelfOrderReceipt) => void;
}

function validate(name: string, phone: string, items: NewItem[], consent: boolean): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  if (name.trim().length < 3) errors.name = 'Escreva seu nome completo.';
  if (!isValidPhone(phoneDigits(phone))) errors.phone = 'Precisa ter DDD e 10 ou 11 números.';
  if (items.length === 0) errors.items = 'Escolha pelo menos uma peça.';
  if (!consent) errors.consent = 'Marque para enviar o pedido.';
  return errors;
}

export function SelfOrderForm({ campaign, batch, onSent }: SelfOrderFormProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [items, setItems] = useState<NewItem[]>([]);
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [antiBotToken, setAntiBotToken] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const [antiBotError, setAntiBotError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fields = useRef<Partial<Record<Field, HTMLElement | null>>>({});
  const phoneAlert = useRef<HTMLDivElement>(null);
  const desktopAlert = useRef<HTMLDivElement>(null);
  const idempotency = useIdempotencyKey();
  const onToken = useCallback((token: string | null) => setAntiBotToken(token), []);
  const onAntiBotError = useCallback((message: string | null) => setAntiBotError(message), []);

  // The send error sits next to the button, which on a phone is the fixed bar: move focus
  // there so it is read out and never hides behind the bar (only one of the two is visible).
  useEffect(() => {
    if (!submitError) return;
    const visible = [phoneAlert.current, desktopAlert.current].find((element) => element && element.offsetParent !== null);
    visible?.focus();
  }, [submitError]);

  const errors = validate(name, phone, items, consent);
  const visibleErrors = showErrors ? errors : {};
  const totalCents = items.reduce((sum, item) => sum + priceFor(batch, item.garmentTypeId), 0);
  const full = items.length >= campaign.maxItems;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const firstInvalid = (['name', 'phone', 'items', 'consent'] as Field[]).find((field) => errors[field]);
    if (firstInvalid) {
      setShowErrors(true);
      fields.current[firstInvalid]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      fields.current[firstInvalid]?.focus({ preventScroll: true });
      return;
    }
    if (campaign.antiBot && !antiBotToken) {
      setSubmitError(antiBotError ?? 'Conclua a verificação de segurança logo acima do botão.');
      return;
    }
    setSending(true);
    setSubmitError(undefined);
    try {
      const receipt = await publicApi.order(campaign.slug, {
        name: name.trim(),
        phone: phoneDigits(phone),
        items: items.map((item) => ({ ...item, forWhom: item.forWhom?.trim() || null })),
        consent,
        website,
        antiBotToken,
      }, idempotency.key);
      window.scrollTo(0, 0);
      onSent(receipt);
    } catch (error) {
      setSending(false);
      idempotency.renewAfter(error);
      setSubmitError(submitErrorMessage(error));
    }
  }

  const summary = (
    <div aria-live="polite">
      <p className="text-[15px] text-muted">{items.length === 0 ? 'Nenhuma peça' : pluralize(items.length, 'peça', 'peças')}</p>
      <p className="font-display text-[28px] leading-none font-bold tabular">{formatMoney(totalCents)}</p>
    </div>
  );

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)} className={`${submitError ? 'pb-[calc(200px+env(safe-area-inset-bottom,0px))]' : 'pb-[calc(112px+env(safe-area-inset-bottom,0px))]'} lg:pb-16`}>
      <div className="mx-auto max-w-6xl px-4 pt-safe lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10 lg:px-8">
        <div className="space-y-8">
          <BrandHeader campaign={campaign} compact />
          <p className="-mt-4 text-center text-[15px] text-muted">
            {batchLabel(batch.number)} · pedidos até {formatDayMonth(batch.endsOn)}
          </p>

          <section aria-labelledby="you" className="space-y-4">
            <h2 id="you" className="font-display text-[24px] font-bold">
              Seus dados
            </h2>
            <TextField
              ref={(element) => {
                fields.current.name = element;
              }}
              label="Nome completo"
              autoComplete="name"
              autoCapitalize="words"
              enterKeyHint="next"
              maxLength={80}
              value={name}
              error={visibleErrors.name}
              onChange={(event) => setName(event.target.value)}
            />
            <TextField
              ref={(element) => {
                fields.current.phone = element;
              }}
              label="WhatsApp"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="(00) 90000-0000"
              value={phone}
              error={visibleErrors.phone}
              hint="Para a equipe confirmar o pedido com você."
              onChange={(event) => setPhone(event.target.value)}
            />
            {/* Honeypot (RN-38): off screen and out of the tab order; people never fill it. */}
            <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label>
                Site
                <input tabIndex={-1} autoComplete="off" name="website" value={website} onChange={(event) => setWebsite(event.target.value)} />
              </label>
            </div>
          </section>

          <section aria-labelledby="items" className="space-y-4">
            <h2 id="items" className="font-display text-[24px] font-bold">
              Quais peças?
            </h2>
            <ItemPicker
              campaign={campaign}
              batch={batch}
              items={items}
              onAdd={(item) => {
                if (!full) setItems((current) => [...current, item]);
              }}
            />
            {full && (
              <p role="status" className="px-1 text-[14px] text-warning">
                Até {campaign.maxItems} peças por pedido. Para mais, faça outro pedido.
              </p>
            )}
            {/* One message for both layouts: the chosen list lives in different places on phone and desktop. */}
            <p
              ref={(element) => {
                fields.current.items = element;
              }}
              tabIndex={-1}
              role={visibleErrors.items ? 'alert' : undefined}
              className="px-1 text-[14px] text-danger outline-none empty:hidden"
            >
              {visibleErrors.items}
            </p>
          </section>

          <section aria-labelledby="chosen" className="lg:hidden">
            <h2 id="chosen" className="mb-3 px-1 text-[15px] font-semibold text-muted">
              Seu pedido
            </h2>
            <ChosenItems campaign={campaign} batch={batch} items={items} setItems={setItems} />
          </section>

          <Consent
            checked={consent}
            error={visibleErrors.consent}
            inputRef={(element) => {
              fields.current.consent = element;
            }}
            onChange={setConsent}
          />

          {campaign.antiBot && <AntiBotCheck siteKey={campaign.antiBot.siteKey} onToken={onToken} onError={onAntiBotError} />}
        </div>

        {/* Desktop: the order builds up on the right, always visible. */}
        <aside className="hidden lg:block">
          <div className="sticky top-8 mt-10 space-y-4">
            <h2 className="px-1 text-[15px] font-semibold text-muted">Seu pedido</h2>
            <ChosenItems campaign={campaign} batch={batch} items={items} setItems={setItems} />
            <div className="rounded-2xl bg-surface p-5">
              {submitError && <SubmitAlert message={submitError} alertRef={desktopAlert} className="mb-4" />}
              {summary}
              <Button type="submit" size="lg" fullWidth className="mt-4" loading={sending}>
                Enviar pedido
              </Button>
            </div>
          </div>
        </aside>
      </div>

      {/* Phone: total and the main action stay under the thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bar pb-safe backdrop-blur-xl lg:hidden">
        {submitError && (
          <div className="mx-auto max-w-lg px-4 pt-3">
            <SubmitAlert message={submitError} alertRef={phoneAlert} />
          </div>
        )}
        <div className="mx-auto flex max-w-lg items-center gap-4 px-4 py-3">
          <div className="min-w-0 flex-1">{summary}</div>
          <Button type="submit" size="lg" loading={sending} className="shrink-0">
            Enviar pedido
          </Button>
        </div>
      </div>
    </form>
  );
}

function ChosenItems({
  campaign,
  batch,
  items,
  setItems,
}: {
  campaign: PublicCampaign;
  batch: NonNullable<PublicCampaign['batch']>;
  items: NewItem[];
  setItems: (update: (current: NewItem[]) => NewItem[]) => void;
}) {
  return (
    <DraftItems
      campaign={campaign}
      batch={batch}
      items={items}
      onChange={(index, item) => setItems((current) => current.map((row, i) => (i === index ? item : row)))}
      onRemove={(index) => setItems((current) => current.filter((_, i) => i !== index))}
    />
  );
}

/** The server's message is ready to show; these codes get a plainer one for someone outside the team. */
function submitErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Não foi possível enviar. Confira a internet e tente de novo.';
  switch (error.code) {
    case 'SELF_ORDER_CLOSED':
      return 'Os pedidos pelo link fecharam. Fale com a equipe pelo WhatsApp.';
    case 'TOO_MANY_PENDING':
      return 'Não conseguimos receber pedidos agora. Tente de novo mais tarde.';
    case 'ANTI_BOT_FAILED':
      return 'A verificação de segurança falhou. Recarregue a página e tente de novo.';
    case 'VALIDATION_ERROR':
      return Object.values(error.fields)[0] ?? error.message;
    default:
      return error.message;
  }
}

function SubmitAlert({ message, alertRef, className = '' }: { message: string; alertRef: RefObject<HTMLDivElement | null>; className?: string }) {
  return (
    <div
      ref={alertRef}
      role="alert"
      tabIndex={-1}
      className={`flex items-start gap-2.5 rounded-2xl bg-danger-soft px-4 py-3 text-[15px] leading-snug text-danger outline-none focus-visible:ring-2 focus-visible:ring-danger ${className}`}
    >
      <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

/** RN-39: short, plain-language consent. Required to send. */
function Consent({
  checked,
  error,
  inputRef,
  onChange,
}: {
  checked: boolean;
  error?: string;
  inputRef: (element: HTMLInputElement | null) => void;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div>
      <label
        className={`flex cursor-pointer items-start gap-3 rounded-2xl border bg-surface p-4 ${error ? 'border-danger' : 'border-transparent'}`}
      >
        <input
          ref={inputRef}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'consent-error' : undefined}
          className="mt-0.5 size-6 shrink-0 accent-[var(--app-brand)]"
        />
        <span className="text-[15px] leading-relaxed text-pretty">
          Concordo em usar meu nome e meu WhatsApp só para este pedido: confirmar, cobrar e entregar.
        </span>
      </label>
      {error && (
        <p id="consent-error" className="mt-1.5 px-1 text-[14px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
