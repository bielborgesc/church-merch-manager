import type { Campaign } from '../../campaign/domain/campaign.js';
import type { Item, Order } from '../../orders/domain/order.js';
import { calculateTotals, isCancelled } from '../../orders/domain/totals.js';

export interface SummaryMoney {
  soldCents: number;
  paidCents: number;
  dueCents: number;
  creditCents: number;
}

export interface GridRow {
  garmentTypeId: string;
  colorId: string;
  kids: boolean;
  counts: Record<string, number>;
  total: number;
}

export interface OrdersOverview {
  people: { paid: number; partial: number; unpaid: number };
  money: SummaryMoney;
  items: { sold: number; delivered: number };
  grid: { rows: GridRow[]; total: number };
}

/**
 * RN-27 and RN-28. Money adds up every order, cancelled ones included, so money
 * received for a cancelled item still shows (as credit). People count only orders
 * that are not cancelled.
 */
export function overviewOf(orders: readonly Order[], catalog: Pick<Campaign, 'garmentTypes' | 'colors' | 'adultSizes' | 'kidsSizes'>): OrdersOverview {
  const people = { paid: 0, partial: 0, unpaid: 0 };
  const money: SummaryMoney = { soldCents: 0, paidCents: 0, dueCents: 0, creditCents: 0 };
  for (const order of orders) {
    const totals = calculateTotals(order.items, order.payments);
    money.soldCents += totals.totalCents;
    money.paidCents += totals.paidCents;
    money.dueCents += totals.dueCents;
    money.creditCents += totals.creditCents;
    if (!isCancelled(order)) people[totals.status] += 1;
  }
  const activeItems = orders.flatMap((order) => order.items.filter((item) => item.status === 'active'));
  return {
    people,
    money,
    items: { sold: activeItems.length, delivered: activeItems.filter((item) => item.delivery !== null).length },
    grid: { rows: gridRows(activeItems, catalog), total: activeItems.length },
  };
}

/** Type × color × size counts, in the order type → color → adult before kids. */
function gridRows(items: readonly Item[], catalog: Pick<Campaign, 'garmentTypes' | 'colors' | 'adultSizes' | 'kidsSizes'>): GridRow[] {
  const rows = new Map<string, GridRow>();
  for (const item of items) {
    const key = `${item.garmentTypeId}|${item.colorId}|${item.kids}`;
    const row = rows.get(key) ?? { garmentTypeId: item.garmentTypeId, colorId: item.colorId, kids: item.kids, counts: {}, total: 0 };
    row.counts[item.size] = (row.counts[item.size] ?? 0) + 1;
    row.total += 1;
    rows.set(key, row);
  }
  const position = (ids: readonly { id: string }[], id: string) => ids.findIndex((row) => row.id === id);
  return [...rows.values()]
    .sort(
      (a, b) =>
        position(catalog.garmentTypes, a.garmentTypeId) - position(catalog.garmentTypes, b.garmentTypeId) ||
        position(catalog.colors, a.colorId) - position(catalog.colors, b.colorId) ||
        Number(a.kids) - Number(b.kids),
    )
    .map((row) => ({ ...row, counts: inSizeOrder(row.counts, row.kids ? catalog.kidsSizes : catalog.adultSizes) }));
}

function inSizeOrder(counts: Record<string, number>, sizes: readonly string[]): Record<string, number> {
  const ordered = Object.keys(counts).sort((a, b) => sizes.indexOf(a) - sizes.indexOf(b));
  return Object.fromEntries(ordered.map((size) => [size, counts[size]!]));
}
