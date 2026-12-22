import type { IsoDate } from '../../../shared/domain/calendar.js';
import { DomainError, forbidden, ValidationError } from '../../../shared/domain/domain-error.js';
import { canChooseAnyBatch } from '../../auth/domain/permissions.js';
import type { Role } from '../../auth/domain/role.js';
import { currentBatchOf, priceOf, type Batch, type Campaign } from '../../campaign/domain/campaign.js';
import type { ItemStatus } from './order.js';

export const MAX_ITEMS_PER_CALL = 30;
export const MAX_FOR_WHOM_LENGTH = 60;

export interface NewItem {
  garmentTypeId: string;
  colorId: string;
  size: string;
  kids: boolean;
  forWhom: string | null;
}

export interface PricedItem extends NewItem {
  amountCents: number;
}

/**
 * RN-03: the current batch by default; another one only for the admin. Throws when
 * there is no batch to use.
 */
export function chooseBatch(campaign: Campaign, requestedBatchId: string | null, role: Role, today: IsoDate): Batch {
  const current = currentBatchOf(campaign.batches, today);
  if (!requestedBatchId) {
    if (!current) throw new DomainError('unprocessable', 'NO_CURRENT_BATCH', 'Nenhum lote está aberto hoje.');
    return current;
  }
  const batch = campaign.batches.find((row) => row.id === requestedBatchId);
  if (!batch) throw new ValidationError({ batchId: 'Lote não encontrado.' });
  assertBatchAllowed(batch, current, role);
  return batch;
}

/** RN-03: placing items in a batch out of its period is the admin's call. */
export function assertBatchAllowed(batch: Batch, current: Batch | null, role: Role): void {
  if (batch.id !== current?.id && !canChooseAnyBatch(role)) {
    throw forbidden('Só a administração lança pedido fora do lote atual.');
  }
}

/**
 * RN-09: checks each item against the catalog and copies the batch price into it.
 * Inactive or unknown types and colors, sizes out of the list and kids sizes for a
 * type without them are refused.
 */
export function priceItems(
  items: readonly NewItem[],
  campaign: Campaign,
  batch: Batch,
  maxItems: number = MAX_ITEMS_PER_CALL,
): PricedItem[] {
  const fields: Record<string, string> = {};
  if (items.length === 0 || items.length > maxItems) fields['items'] = `Escolha de 1 a ${maxItems} peças.`;
  const priced = items.map((item, index) => {
    const problem = itemProblem(item, campaign, batch);
    if (problem) fields[`items.${index}`] = problem;
    return { ...item, amountCents: priceOf(batch, item.garmentTypeId) ?? 0 };
  });
  if (Object.keys(fields).length > 0) throw new ValidationError(fields);
  return priced;
}

function itemProblem(item: NewItem, campaign: Campaign, batch: Batch): string | null {
  const type = campaign.garmentTypes.find((row) => row.id === item.garmentTypeId && row.active);
  const color = campaign.colors.find((row) => row.id === item.colorId && row.active);
  const sizes = item.kids ? campaign.kidsSizes : campaign.adultSizes;
  if (!type || !color || !sizes.includes(item.size)) return 'Alguma peça tem modelo, cor ou tamanho que não existe.';
  if (item.kids && !type.allowsKids) return `${type.name} não tem tamanho infantil.`;
  if (item.forWhom && item.forWhom.length > MAX_FOR_WHOM_LENGTH) return `"Para quem" pode ter até ${MAX_FOR_WHOM_LENGTH} caracteres.`;
  if (priceOf(batch, item.garmentTypeId) === null) return `${type.name} não tem preço neste lote.`;
  return null;
}

/** RN-12 and RN-13: only an active item that was not delivered can be cancelled or transferred. */
export function assertItemChangeable(item: { status: ItemStatus; delivered: boolean }): void {
  if (item.status !== 'active') {
    throw new DomainError('conflict', 'ITEM_NOT_ACTIVE', 'Esta peça já foi cancelada ou repassada.');
  }
  if (item.delivered) {
    throw new DomainError('conflict', 'ITEM_DELIVERED', 'Esta peça já foi entregue. Desfaça a entrega antes.');
  }
}

/** RN-16: a refund can give back at most what was paid. */
export function assertPaymentAllowed(amountCents: number, paidCents: number): void {
  if (amountCents < 0 && -amountCents > paidCents) {
    throw new DomainError('unprocessable', 'REFUND_EXCEEDS_PAID', 'A devolução é maior do que o valor pago.');
  }
}

/** Voiding a payment must not leave the order with more refunded than paid. */
export function assertVoidAllowed(payment: { amountCents: number; voided: boolean }, paidCents: number): void {
  if (payment.voided) throw new DomainError('conflict', 'ALREADY_VOIDED', 'Este pagamento já foi desfeito.');
  if (paidCents - payment.amountCents < 0) {
    throw new DomainError(
      'unprocessable',
      'REFUND_EXCEEDS_PAID',
      'Desfazer este pagamento deixaria a devolução maior do que o pago. Desfaça a devolução antes.',
    );
  }
}

export function assertNotFuture(date: IsoDate, today: IsoDate, field: string): void {
  if (date > today) throw new ValidationError({ [field]: 'A data não pode ser no futuro.' });
}

/** RN-25: only active items that were not delivered yet, all from this order. */
export function assertDeliverable(
  itemIds: readonly string[],
  orderItems: readonly { id: string; status: ItemStatus; delivered: boolean }[],
): void {
  const byId = new Map(orderItems.map((item) => [item.id, item]));
  if (itemIds.some((id) => !byId.has(id))) {
    throw new DomainError('unprocessable', 'ITEM_FROM_OTHER_ORDER', 'Alguma peça não é deste pedido.');
  }
  const items = itemIds.map((id) => byId.get(id)!);
  if (items.some((item) => item.status !== 'active')) {
    throw new DomainError('conflict', 'ITEM_NOT_ACTIVE', 'Alguma peça foi cancelada ou repassada.');
  }
  const delivered = items.filter((item) => item.delivered).map((item) => item.id);
  if (delivered.length > 0) {
    throw new DomainError('conflict', 'ALREADY_DELIVERED', 'Alguma peça já foi entregue.', { itemIds: delivered });
  }
}
