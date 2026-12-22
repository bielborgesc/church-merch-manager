import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Plus, Trash2 } from 'lucide-react';
import { ApiError } from '../../api/client';
import { campaignApi } from '../../api/endpoints';
import { queryKeys, useCampaign } from '../../api/queries';
import type { Batch, Campaign, CampaignInput, Color, GarmentType, PixSettings, SelfOrderSettings } from '../../api/types';
import { useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Section } from '../../components/ui/Section';
import { ErrorState, LoadingRows } from '../../components/ui/States';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { batchLabel, priceFor } from '../../lib/catalog';
import { addDays } from '../../lib/dates';
import { centsToInput, parseMoneyInput } from '../../lib/money';
import { normalizePixKey, PIX_KEY_ERROR } from '../../lib/pix';
import { LogoPicker } from './LogoPicker';
import { PixFields, type PixDraft } from './PixFields';
import { SelfOrderFields, type SelfOrderDraft } from './SelfOrderFields';
import { SLUG_PATTERN } from '../../lib/slug';
import { formatPhone, isValidPhone, phoneDigits } from '../../lib/phone';

// The admin edits the whole campaign and saves once (PUT /campaigns/current);
// only the logo is saved on pick, through its own endpoint.
// Prices are kept as typed text until saving, so "45,5" can be typed freely.

interface InstallmentDraft {
  number: number;
  dueOn: string;
  /** Empty = an even share of what is left (RN-29). */
  amount: string;
}

interface BatchDraft extends Omit<Batch, 'prices' | 'installments'> {
  prices: Record<string, string>;
  installments: InstallmentDraft[];
}

interface CampaignDraft extends Omit<CampaignInput, 'batches' | 'adultSizes' | 'kidsSizes' | 'pix' | 'selfOrder'> {
  adultSizes: string;
  kidsSizes: string;
  batches: BatchDraft[];
  pix: PixDraft;
  selfOrder: SelfOrderDraft;
}

function toDraft(campaign: Campaign): CampaignDraft {
  return {
    id: campaign.id,
    name: campaign.name,
    year: campaign.year,
    garmentTypes: campaign.garmentTypes,
    colors: campaign.colors,
    chargeMessageTemplate: campaign.chargeMessageTemplate,
    confirmationMessageTemplate: campaign.confirmationMessageTemplate,
    selfOrder: { ...campaign.selfOrder, whatsAppPhone: formatPhone(campaign.selfOrder.whatsAppPhone) },
    // The logo is not part of the form: it is saved through its own endpoint.
    branding: {
      organizationName: campaign.branding.organizationName,
      congregation: campaign.branding.congregation,
      pdfTitle: campaign.branding.pdfTitle,
    },
    pix: campaign.pix
      ? { ...campaign.pix, bank: campaign.pix.bank ?? '' }
      : { keyType: 'email', key: '', holder: '', bank: '' },
    adultSizes: campaign.adultSizes.join(', '),
    kidsSizes: campaign.kidsSizes.join(', '),
    batches: campaign.batches.map((batch) => ({
      ...batch,
      prices: Object.fromEntries(campaign.garmentTypes.map((type) => [type.id, centsToInput(priceFor(batch, type.id))])),
      installments: batch.installments.map((installment) => ({
        number: installment.number,
        dueOn: installment.dueOn,
        amount: installment.amountCents == null ? '' : centsToInput(installment.amountCents),
      })),
    })),
  };
}

function splitSizes(text: string): string[] {
  return text
    .split(/[,;\s]+/)
    .map((size) => size.trim().toUpperCase())
    .filter(Boolean);
}

/** Returns the payload, or the first problem to show. */
function fromDraft(draft: CampaignDraft): CampaignInput | string {
  if (!draft.branding.organizationName.trim()) return 'Diga o nome do grupo.';
  if (!draft.name.trim()) return 'Dê um nome para o evento.';
  if (!draft.branding.pdfTitle.trim()) return 'Dê um título para o PDF.';
  const pix = pixFromDraft(draft.pix);
  if (typeof pix === 'string') return pix;
  if (!draft.chargeMessageTemplate.includes('{valor}')) return 'A mensagem de cobrança precisa ter {valor}.';
  const selfOrder = selfOrderFromDraft(draft.selfOrder);
  if (typeof selfOrder === 'string') return selfOrder;
  if (!draft.confirmationMessageTemplate.includes('{valor}')) return 'A mensagem ao confirmar precisa ter {valor}.';
  if (draft.garmentTypes.some((type) => !type.name.trim())) return 'Todo modelo precisa de nome.';
  if (draft.colors.some((color) => !color.name.trim())) return 'Toda cor precisa de nome.';
  const batches: Batch[] = [];
  for (const batch of draft.batches) {
    if (batch.endsOn < batch.startsOn) return `${batchLabel(batch.number)}: o prazo termina antes de começar.`;
    const prices = [];
    for (const type of draft.garmentTypes) {
      const cents = parseMoneyInput(batch.prices[type.id] ?? '');
      if (!cents || cents <= 0) return `${batchLabel(batch.number)}: confira o preço de ${type.name || 'cada modelo'}.`;
      prices.push({ garmentTypeId: type.id, amountCents: cents });
    }
    if (batch.installments.length < 1 || batch.installments.length > 6) return `${batchLabel(batch.number)}: de 1 a 6 parcelas.`;
    const installments = [];
    for (const installment of batch.installments) {
      const amountCents = installment.amount.trim() ? parseMoneyInput(installment.amount) : null;
      if (amountCents !== null && !(amountCents > 0)) return `${batchLabel(batch.number)}: confira o valor da ${installment.number}ª parcela.`;
      installments.push({ number: installment.number, dueOn: installment.dueOn, amountCents });
    }
    batches.push({ ...batch, prices, installments });
  }
  return {
    ...draft,
    branding: { ...draft.branding, congregation: draft.branding.congregation.trim() },
    pix,
    selfOrder,
    adultSizes: splitSizes(draft.adultSizes),
    kidsSizes: splitSizes(draft.kidsSizes),
    batches,
  };
}

function pixFromDraft(pix: PixDraft): PixSettings | null | string {
  if (!pix.key.trim()) return null;
  const key = normalizePixKey(pix.keyType, pix.key);
  if (!key) return PIX_KEY_ERROR[pix.keyType];
  if (!pix.holder.trim()) return 'Diga em nome de quem está a chave Pix.';
  return { keyType: pix.keyType, key, holder: pix.holder.trim(), bank: pix.bank.trim() || null };
}

/** The Pix as it will be saved, for previews; null while the key is empty or invalid. */
function previewPix(pix: PixDraft): PixSettings | null {
  const saved = pixFromDraft(pix);
  return typeof saved === 'string' ? null : saved;
}

function selfOrderFromDraft(selfOrder: SelfOrderDraft): SelfOrderSettings | string {
  const phone = phoneDigits(selfOrder.whatsAppPhone);
  if (!SLUG_PATTERN.test(selfOrder.slug)) return 'Confira o endereço do link: de 3 a 40 letras minúsculas, números ou hífens.';
  if (phone && !isValidPhone(phone)) return 'Confira o WhatsApp para receber pedidos: DDD e 10 ou 11 dígitos.';
  if (selfOrder.enabled && !phone) return 'Para ligar o link, informe o WhatsApp que recebe os pedidos.';
  return { enabled: selfOrder.enabled, slug: selfOrder.slug, whatsAppPhone: phone || null };
}

// New rows get a temporary id so prices can point at them; the backend assigns the real one.
const tempId = (prefix: string) => `new-${prefix}-${crypto.randomUUID().slice(0, 6)}`;

export function CampaignSettingsPage() {
  const campaign = useCampaign();
  const back = (
    <Link to="/mais" className="flex min-h-11 items-center gap-0.5 rounded-xl pr-3 text-[17px] font-medium text-brand dark:text-accent">
      <ChevronLeft aria-hidden className="size-6" />
      Mais
    </Link>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 lg:px-10">
      <PageHeader title="Campanha" leading={back} />
      <div className="mt-6">
        {campaign.isPending ? (
          <LoadingRows rows={5} label="Carregando campanha" />
        ) : campaign.isError ? (
          <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />
        ) : (
          <CampaignForm key={campaign.data.id} campaign={campaign.data} />
        )}
      </div>
    </div>
  );
}

function CampaignForm({ campaign }: { campaign: Campaign }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => toDraft(campaign));
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const update = (changes: Partial<CampaignDraft>) => setDraft((current) => ({ ...current, ...changes }));
  const updateBranding = (changes: Partial<CampaignDraft['branding']>) =>
    setDraft((current) => ({ ...current, branding: { ...current.branding, ...changes } }));
  const updatePix = (changes: Partial<PixDraft>) => setDraft((current) => ({ ...current, pix: { ...current.pix, ...changes } }));
  const updateType = (index: number, changes: Partial<GarmentType>) =>
    update({ garmentTypes: draft.garmentTypes.map((type, i) => (i === index ? { ...type, ...changes } : type)) });
  const updateColor = (index: number, changes: Partial<Color>) =>
    update({ colors: draft.colors.map((color, i) => (i === index ? { ...color, ...changes } : color)) });
  const updateBatch = (index: number, changes: Partial<BatchDraft>) =>
    update({ batches: draft.batches.map((batch, i) => (i === index ? { ...batch, ...changes } : batch)) });

  function addBatch() {
    const last = draft.batches.at(-1);
    const startsOn = last ? addDays(last.endsOn, 1) : new Date().toISOString().slice(0, 10);
    update({
      batches: [
        ...draft.batches,
        {
          id: tempId('b'),
          number: (last?.number ?? 0) + 1,
          startsOn,
          endsOn: addDays(startsOn, 29),
          prices: { ...(last?.prices ?? {}) },
          installments: [{ number: 1, dueOn: addDays(startsOn, 40), amount: '' }],
        },
      ],
    });
  }

  async function save() {
    const payload = fromDraft(draft);
    if (typeof payload === 'string') {
      setError(payload);
      return;
    }
    setError(undefined);
    setSaving(true);
    try {
      const saved = await campaignApi.save(payload);
      queryClient.setQueryData(queryKeys.campaign, saved);
      void queryClient.invalidateQueries({ queryKey: ['summary'] });
      setDraft(toDraft(saved));
      toast('Campanha salva');
    } catch (caught) {
      setError(caught instanceof ApiError ? (Object.values(caught.fields)[0] ?? caught.message) : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8 pb-28 lg:pb-10">
      <Section title="Marca">
        <div className="space-y-4 p-4">
          <TextField
            label="Nome do grupo"
            autoComplete="organization"
            placeholder="Ex.: Juventude da Igreja"
            value={draft.branding.organizationName}
            onChange={(event) => updateBranding({ organizationName: event.target.value })}
          />
          <div className="grid grid-cols-[1fr_6.5rem] gap-3">
            <TextField
              label="Nome do evento"
              autoComplete="off"
              placeholder="Ex.: Camisetas 2027"
              value={draft.name}
              onChange={(event) => update({ name: event.target.value })}
            />
            <TextField
              label="Ano"
              inputMode="numeric"
              autoComplete="off"
              value={String(draft.year)}
              onChange={(event) => update({ year: Number(event.target.value.replace(/\D/g, '').slice(0, 4)) || 0 })}
            />
          </div>
          <TextField
            label="Congregação (opcional)"
            autoComplete="off"
            value={draft.branding.congregation}
            onChange={(event) => updateBranding({ congregation: event.target.value })}
          />
          <TextField
            label="Título do PDF"
            autoComplete="off"
            hint="Cabeçalho do pedido ao fornecedor."
            value={draft.branding.pdfTitle}
            onChange={(event) => updateBranding({ pdfTitle: event.target.value })}
          />
          <LogoPicker campaign={campaign} />
        </div>
      </Section>

      <Section title="Pix e mensagem">
        <PixFields
          pix={draft.pix}
          template={draft.chargeMessageTemplate}
          eventName={draft.name}
          onPixChange={updatePix}
          onTemplateChange={(chargeMessageTemplate) => update({ chargeMessageTemplate })}
        />
      </Section>

      <Section title="Pedido pelo link">
        <SelfOrderFields
          draft={draft.selfOrder}
          savedSlug={campaign.selfOrder.slug}
          template={draft.confirmationMessageTemplate}
          previewCampaign={{ name: draft.name, pix: previewPix(draft.pix) }}
          onChange={(changes) => setDraft((current) => ({ ...current, selfOrder: { ...current.selfOrder, ...changes } }))}
          onTemplateChange={(confirmationMessageTemplate) => update({ confirmationMessageTemplate })}
        />
      </Section>

      <Section title="Modelos">
        <ul>
          {draft.garmentTypes.map((type, index) => (
            <EditableRow
              key={type.id}
              onRemove={() => update({ garmentTypes: draft.garmentTypes.filter((_, i) => i !== index) })}
              removeLabel={`Remover ${type.name || 'modelo'}`}
            >
              <input
                aria-label="Nome do modelo"
                value={type.name}
                onChange={(event) => updateType(index, { name: event.target.value })}
                className="h-11 min-w-0 flex-1 rounded-xl bg-fill px-3 outline-none focus:ring-2 focus:ring-brand/40"
              />
              <label className="flex min-h-11 shrink-0 items-center gap-2 text-[15px]">
                <input
                  type="checkbox"
                  checked={type.allowsKids}
                  onChange={(event) => updateType(index, { allowsKids: event.target.checked })}
                  className="size-5 accent-[var(--app-brand)]"
                />
                Infantil
              </label>
            </EditableRow>
          ))}
        </ul>
        <AddRowButton
          label="Adicionar modelo"
          onClick={() => update({ garmentTypes: [...draft.garmentTypes, { id: tempId('t'), name: '', allowsKids: false, active: true }] })}
        />
      </Section>

      <Section title="Cores do ano">
        <ul>
          {draft.colors.map((color, index) => (
            <EditableRow
              key={color.id}
              onRemove={() => update({ colors: draft.colors.filter((_, i) => i !== index) })}
              removeLabel={`Remover ${color.name || 'cor'}`}
            >
              <input
                type="color"
                aria-label={`Amostra da cor ${color.name}`}
                value={color.hex}
                onChange={(event) => updateColor(index, { hex: event.target.value })}
                className="size-11 shrink-0 cursor-pointer rounded-xl border border-line bg-transparent p-1"
              />
              <input
                aria-label="Nome da cor"
                value={color.name}
                onChange={(event) => updateColor(index, { name: event.target.value })}
                className="h-11 min-w-0 flex-1 rounded-xl bg-fill px-3 outline-none focus:ring-2 focus:ring-brand/40"
              />
            </EditableRow>
          ))}
        </ul>
        <AddRowButton
          label="Adicionar cor"
          onClick={() => update({ colors: [...draft.colors, { id: tempId('c'), name: '', hex: '#888888', active: true }] })}
        />
      </Section>

      <Section title="Tamanhos">
        <div className="space-y-4 p-4">
          <TextField label="Adulto" hint="Separe por vírgula, na ordem da grade." value={draft.adultSizes} onChange={(event) => update({ adultSizes: event.target.value })} />
          <TextField label="Infantil" value={draft.kidsSizes} onChange={(event) => update({ kidsSizes: event.target.value })} />
        </div>
      </Section>

      {draft.batches.map((batch, index) => (
        <Section
          key={batch.id}
          title={batchLabel(batch.number)}
          trailing={
            <button
              type="button"
              onClick={() => update({ batches: draft.batches.filter((_, i) => i !== index) })}
              className="-my-2 min-h-11 rounded-xl px-2 text-[15px] font-semibold text-danger"
            >
              Remover lote
            </button>
          }
        >
          <div className="space-y-4 p-4">
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Começa" type="date" value={batch.startsOn} onChange={(event) => updateBatch(index, { startsOn: event.target.value })} />
              <TextField label="Prazo final" type="date" value={batch.endsOn} onChange={(event) => updateBatch(index, { endsOn: event.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {draft.garmentTypes.map((type) => (
                <TextField
                  key={type.id}
                  label={type.name || 'Modelo'}
                  prefix="R$"
                  inputMode="decimal"
                  value={batch.prices[type.id] ?? ''}
                  onChange={(event) => updateBatch(index, { prices: { ...batch.prices, [type.id]: event.target.value } })}
                />
              ))}
            </div>
            <div>
              <p className="mb-1.5 text-[15px] font-medium">Parcelas do repasse ao fornecedor</p>
              <ul className="space-y-3">
                {batch.installments.map((installment, installmentIndex) => {
                  const updateInstallment = (changes: Partial<InstallmentDraft>) =>
                    updateBatch(index, {
                      installments: batch.installments.map((row, i) => (i === installmentIndex ? { ...row, ...changes } : row)),
                    });
                  return (
                    <li key={installment.number} className="rounded-2xl bg-fill/60 p-3 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[15px] font-semibold">{installment.number}ª parcela</span>
                        <button
                          type="button"
                          disabled={batch.installments.length === 1}
                          onClick={() =>
                            updateBatch(index, {
                              installments: batch.installments
                                .filter((_, i) => i !== installmentIndex)
                                .map((row, i) => ({ ...row, number: i + 1 })),
                            })
                          }
                          aria-label={`Remover ${installment.number}ª parcela`}
                          className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-danger disabled:opacity-30"
                        >
                          <Trash2 aria-hidden className="size-5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="min-w-0">
                          <span className="mb-1 block text-[13px] text-muted">Vencimento</span>
                          <input
                            type="date"
                            value={installment.dueOn}
                            onChange={(event) => updateInstallment({ dueOn: event.target.value })}
                            className="h-11 w-full min-w-0 rounded-xl bg-surface px-3 outline-none focus:ring-2 focus:ring-brand/40"
                          />
                        </label>
                        <label className="min-w-0">
                          <span className="mb-1 block text-[13px] text-muted">Valor (R$)</span>
                          <input
                            inputMode="decimal"
                            autoComplete="off"
                            aria-describedby={`installments-hint-${batch.id}`}
                            placeholder="Automático"
                            value={installment.amount}
                            onChange={(event) => updateInstallment({ amount: event.target.value })}
                            className="h-11 w-full min-w-0 rounded-xl bg-surface px-3 text-[16px] tabular outline-none placeholder:text-muted focus:ring-2 focus:ring-brand/40"
                          />
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p id={`installments-hint-${batch.id}`} className="mt-1.5 text-[14px] text-muted">
                Vazio = divide o restante igualmente.
              </p>
              {batch.installments.length < 6 && (
                <button
                  type="button"
                  onClick={() =>
                    updateBatch(index, {
                      installments: [
                        ...batch.installments,
                        { number: batch.installments.length + 1, dueOn: addDays(batch.installments.at(-1)?.dueOn ?? batch.endsOn, 30), amount: '' },
                      ],
                    })
                  }
                  className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-1 text-[15px] font-semibold text-brand dark:text-accent"
                >
                  <Plus aria-hidden className="size-4" />
                  Adicionar parcela
                </button>
              )}
            </div>
          </div>
        </Section>
      ))}

      <Button variant="secondary" fullWidth icon={<Plus aria-hidden className="size-5" />} onClick={addBatch}>
        Adicionar lote
      </Button>

      <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom,0px))] z-30 border-t border-line bg-bar px-4 py-3 backdrop-blur-xl lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        {error && (
          <p role="alert" className="mb-2 text-center text-[15px] text-danger lg:text-left">
            {error}
          </p>
        )}
        <Button size="lg" fullWidth loading={saving} onClick={() => void save()} className="mx-auto max-w-lg lg:mx-0 lg:w-auto">
          Salvar campanha
        </Button>
      </div>
    </div>
  );
}

function EditableRow({ children, onRemove, removeLabel }: { children: ReactNode; onRemove: () => void; removeLabel: string }) {
  return (
    <li className="flex items-center gap-3 border-b border-line py-2 pr-2 pl-4">
      {children}
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className="grid size-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-danger-soft hover:text-danger"
      >
        <Trash2 aria-hidden className="size-5" />
      </button>
    </li>
  );
}

function AddRowButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center gap-2 px-4 text-[15px] font-semibold text-brand transition-colors hover:bg-fill/60 dark:text-accent"
    >
      <Plus aria-hidden className="size-4" />
      {label}
    </button>
  );
}
