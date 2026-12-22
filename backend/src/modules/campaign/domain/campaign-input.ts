import { cleanPhone } from '../../people/domain/person.js';
import type { Batch, Campaign, Color, GarmentType, Installment, PixSettings, SelfOrderSettings } from './campaign.js';
import { batchLabel } from './campaign.js';
import { normalizePixKey, PIX_KEY_ERROR } from './pix-key.js';

/** Items created on the settings screen carry an id such as "new-t-3f9a1c" until saved. */
export const TEMPORARY_ID_PREFIX = 'new-';

export const MIN_INSTALLMENTS = 1;
export const MAX_INSTALLMENTS = 6;
export const CHARGE_AMOUNT_VARIABLE = '{valor}';
const AMOUNT_MISSING = 'A mensagem precisa ter {valor}.';

/** RN-36: 3 to 40 lowercase letters, digits and hyphens, no hyphen at either end. */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const PHONE_PATTERN = /^\d{10,11}$/;

/** What PUT /campaigns/current receives, after its shape was checked. */
export interface CampaignInput {
  name: string;
  year: number;
  branding: { organizationName: string; congregation: string; pdfTitle: string };
  pix: PixSettings | null;
  chargeMessageTemplate: string;
  selfOrder: SelfOrderSettings;
  confirmationMessageTemplate: string;
  garmentTypes: GarmentType[];
  colors: Color[];
  adultSizes: string[];
  kidsSizes: string[];
  batches: Batch[];
}

export function isTemporaryId(id: string): boolean {
  return id.startsWith(TEMPORARY_ID_PREFIX);
}

/**
 * The business rules of the campaign settings that a field-by-field check cannot
 * see. Returns the input ready to store (Pix key normalized, installments numbered)
 * and one message per invalid field.
 */
export function reviewCampaignInput(
  input: CampaignInput,
  current: Campaign,
): { input: CampaignInput; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const pix = reviewPix(input.pix, fields);
  const selfOrder = reviewSelfOrder(input.selfOrder, fields);

  if (!input.chargeMessageTemplate.includes(CHARGE_AMOUNT_VARIABLE)) fields['chargeMessageTemplate'] = AMOUNT_MISSING;
  if (!input.confirmationMessageTemplate.includes(CHARGE_AMOUNT_VARIABLE)) {
    fields['confirmationMessageTemplate'] = AMOUNT_MISSING;
  }
  checkKnownIds(input.garmentTypes, current.garmentTypes, 'garmentTypes', fields);
  checkKnownIds(input.colors, current.colors, 'colors', fields);
  checkKnownIds(input.batches, current.batches, 'batches', fields);
  checkUnique(input.adultSizes, 'adultSizes', 'Tamanho adulto repetido.', fields);
  checkUnique(input.kidsSizes, 'kidsSizes', 'Tamanho infantil repetido.', fields);
  checkUnique(
    input.batches.map((batch) => String(batch.number)),
    'batches',
    'Dois lotes com o mesmo número.',
    fields,
  );

  const batches = input.batches.map((batch, index) => reviewBatch(batch, index, input.garmentTypes, fields));
  return { input: { ...input, pix, selfOrder, batches }, fields };
}

function reviewSelfOrder(settings: SelfOrderSettings, fields: Record<string, string>): SelfOrderSettings {
  if (!SLUG_PATTERN.test(settings.slug)) fields['selfOrder.slug'] = 'De 3 a 40 letras minúsculas, números ou hífens.';
  // An empty field means "no number", like null; +55 is dropped.
  const whatsAppPhone = cleanPhone(settings.whatsAppPhone);
  if (whatsAppPhone !== null && !PHONE_PATTERN.test(whatsAppPhone)) {
    fields['selfOrder.whatsAppPhone'] = 'WhatsApp com DDD: 10 ou 11 números.';
  } else if (settings.enabled && !whatsAppPhone) {
    fields['selfOrder.whatsAppPhone'] = 'Informe o WhatsApp que recebe os pedidos.';
  }
  return { ...settings, whatsAppPhone };
}

function reviewPix(pix: PixSettings | null, fields: Record<string, string>): PixSettings | null {
  if (!pix) return null;
  const key = normalizePixKey(pix.keyType, pix.key);
  if (!key) fields['pix.key'] = PIX_KEY_ERROR[pix.keyType];
  return { ...pix, key: key ?? pix.key };
}

function reviewBatch(batch: Batch, index: number, types: GarmentType[], fields: Record<string, string>): Batch {
  const path = `batches.${index}`;
  const label = batchLabel(batch.number);
  if (batch.endsOn < batch.startsOn) fields[`${path}.endsOn`] = `${label}: o prazo termina antes de começar.`;

  const typeIds = new Set(types.map((type) => type.id));
  if (batch.prices.some((price) => !typeIds.has(price.garmentTypeId))) {
    fields[`${path}.prices`] = `${label}: há preço para um modelo que não existe.`;
  }
  const missingPrice = types.find(
    (type) => type.active && !batch.prices.some((price) => price.garmentTypeId === type.id),
  );
  if (missingPrice) fields[`${path}.prices`] = `${label}: confira o preço de ${missingPrice.name}.`;

  if (batch.installments.length < MIN_INSTALLMENTS || batch.installments.length > MAX_INSTALLMENTS) {
    fields[`${path}.installments`] = `${label}: de ${MIN_INSTALLMENTS} a ${MAX_INSTALLMENTS} parcelas.`;
  }
  // The position in the list is the installment number: the screen numbers them the same way.
  const installments: Installment[] = batch.installments.map((installment, position) => ({
    ...installment,
    number: position + 1,
  }));
  return { ...batch, installments };
}

function checkKnownIds(
  rows: readonly { id: string }[],
  existing: readonly { id: string }[],
  path: string,
  fields: Record<string, string>,
): void {
  const existingIds = new Set(existing.map((row) => row.id));
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const unknown = !isTemporaryId(row.id) && !existingIds.has(row.id);
    if (unknown || seen.has(row.id)) fields[`${path}.${index}.id`] = 'Item desconhecido. Recarregue a página.';
    seen.add(row.id);
  });
}

function checkUnique(values: readonly string[], path: string, message: string, fields: Record<string, string>): void {
  if (new Set(values).size !== values.length) fields[path] = message;
}

/** RN-03: two batches whose periods share a day, or null. */
export function findBatchOverlap(batches: readonly Batch[]): [Batch, Batch] | null {
  const sorted = [...batches].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  for (let index = 1; index < sorted.length; index++) {
    const previous = sorted[index - 1]!;
    const next = sorted[index]!;
    if (next.startsOn <= previous.endsOn) return [previous, next];
  }
  return null;
}

/** What already has items or orders and so can only be deactivated (RN-02). */
export interface CampaignUsage {
  garmentTypeIds: ReadonlySet<string>;
  colorIds: ReadonlySet<string>;
  adultSizes: ReadonlySet<string>;
  kidsSizes: ReadonlySet<string>;
  batchIds: ReadonlySet<string>;
}

export interface InUseItem {
  id: string;
  name: string;
  /** Types, colors and sizes can be deactivated instead; a batch cannot. */
  canDeactivate: boolean;
}

/** Items the input removes although something already uses them. */
export function findRemovedInUse(current: Campaign, input: CampaignInput, usage: CampaignUsage): InUseItem[] {
  const kept = (rows: readonly { id: string }[]) => new Set(rows.map((row) => row.id));
  const keptTypes = kept(input.garmentTypes);
  const keptColors = kept(input.colors);
  const keptBatches = kept(input.batches);
  const catalog = (id: string, name: string): InUseItem => ({ id, name, canDeactivate: true });
  return [
    ...current.garmentTypes.filter((type) => usage.garmentTypeIds.has(type.id) && !keptTypes.has(type.id)).map((type) => catalog(type.id, type.name)),
    ...current.colors.filter((color) => usage.colorIds.has(color.id) && !keptColors.has(color.id)).map((color) => catalog(color.id, color.name)),
    ...current.batches
      .filter((batch) => usage.batchIds.has(batch.id) && !keptBatches.has(batch.id))
      .map((batch) => ({ id: batch.id, name: batchLabel(batch.number), canDeactivate: false })),
    ...[...usage.adultSizes].filter((size) => !input.adultSizes.includes(size)).map((size) => catalog(size, `tamanho ${size}`)),
    ...[...usage.kidsSizes]
      .filter((size) => !input.kidsSizes.includes(size))
      .map((size) => catalog(size, `tamanho infantil ${size}`)),
  ];
}
