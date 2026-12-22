import type { IsoDate } from '../../../shared/domain/calendar.js';
import { assertNoFieldErrors, ValidationError } from '../../../shared/domain/domain-error.js';
import { currentBatchOf, type Batch, type Campaign } from '../../campaign/domain/campaign.js';
import { priceItems, type NewItem, type PricedItem } from '../../orders/domain/order-rules.js';
import { cleanName, cleanPhone, isValidPhone, nameProblem } from '../../people/domain/person.js';

/** open: taking orders · disabled: turned off by the admin · closed: on, but no batch open today. */
export type SelfOrderStatus = 'open' | 'disabled' | 'closed';

/** RN-36 and RN-37: whether the public page takes orders today, and in which batch. */
export function selfOrderStatus(campaign: Campaign, today: IsoDate): { status: SelfOrderStatus; batch: Batch | null } {
  if (!campaign.selfOrder.enabled) return { status: 'disabled', batch: null };
  const batch = currentBatchOf(campaign.batches, today);
  return batch ? { status: 'open', batch } : { status: 'closed', batch: null };
}

export interface SelfOrderInput {
  name: string;
  phone: string;
  consent: boolean;
  items: NewItem[];
}

export interface ReviewedSelfOrder {
  name: string;
  phone: string;
  items: PricedItem[];
}

/**
 * The rules of a public order: a full name, a phone with area code, the consent
 * (RN-39) and items of the catalog, priced with the batch open now (RN-09).
 */
export function reviewSelfOrder(input: SelfOrderInput, campaign: Campaign, batch: Batch, maxItems: number): ReviewedSelfOrder {
  const fields: Record<string, string> = {};
  const name = cleanName(input.name);
  const phone = cleanPhone(input.phone);
  const problem = nameProblem(name, 'Escreva seu nome completo.');
  if (problem) fields['name'] = problem;
  if (!phone || !isValidPhone(phone)) fields['phone'] = 'Precisa ter DDD e 10 ou 11 números.';
  if (!input.consent) fields['consent'] = 'Marque para enviar o pedido.';

  let items: PricedItem[] = [];
  try {
    items = priceItems(input.items, campaign, batch, maxItems);
  } catch (error) {
    if (!(error instanceof ValidationError)) throw error;
    Object.assign(fields, error.fields);
  }
  assertNoFieldErrors(fields);
  return { name, phone: phone!, items };
}

export function totalOf(items: readonly PricedItem[]): number {
  return items.reduce((sum, item) => sum + item.amountCents, 0);
}
