import type { Batch, Catalog, Item } from '../api/types';

export function batchLabel(number: number): string {
  return `${number}º lote`;
}

export function priceFor(batch: Pick<Batch, 'prices'>, garmentTypeId: string): number {
  return batch.prices.find((price) => price.garmentTypeId === garmentTypeId)?.amountCents ?? 0;
}

export function garmentTypeName(campaign: Catalog, id: string): string {
  return campaign.garmentTypes.find((type) => type.id === id)?.name ?? 'Peça';
}

export function colorOf(campaign: Catalog, id: string) {
  return campaign.colors.find((color) => color.id === id);
}

/** "Normal · Areia · M" or "Normal · Areia · 8 anos". Breaks only after a dot, never before it. */
export function itemLabel(campaign: Catalog, item: Pick<Item, 'garmentTypeId' | 'colorId' | 'size' | 'kids'>): string {
  const size = item.kids ? `${item.size} anos` : item.size;
  return `${garmentTypeName(campaign, item.garmentTypeId)}\u00a0· ${colorOf(campaign, item.colorId)?.name ?? ''}\u00a0· ${size.replace(' ', '\u00a0')}`;
}

export function activeItems<T extends Pick<Item, 'status'>>(items: T[]): T[] {
  return items.filter((item) => item.status === 'active');
}

export function pendingDeliveryItems(items: Item[]): Item[] {
  return activeItems(items).filter((item) => !item.delivery);
}
