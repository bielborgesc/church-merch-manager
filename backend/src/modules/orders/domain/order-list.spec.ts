import { describe, expect, it } from 'vitest';
import type { Item, Order } from './order.js';
import { filterAndSort, type ListedOrder } from './order-list.js';
import type { Totals } from './totals.js';

const item = (overrides: Partial<Item> = {}): Item => ({
  id: 'i',
  garmentTypeId: 't',
  colorId: 'c',
  size: 'M',
  kids: false,
  amountCents: 4500,
  forWhom: null,
  status: 'active',
  delivery: null,
  cancellation: null,
  transfer: null,
  ...overrides,
});

function listed(name: string, dueCents: number, options: { overdue?: boolean; items?: Item[]; cancelled?: boolean } = {}): ListedOrder {
  const totals: Totals = {
    totalCents: 4500,
    paidCents: 4500 - dueCents,
    dueCents,
    creditCents: 0,
    status: dueCents === 0 ? 'paid' : dueCents === 4500 ? 'unpaid' : 'partial',
  };
  const order = { person: { id: name, name, phone: null }, items: options.items ?? [item()] } as Order;
  return {
    order,
    totals,
    cancelled: options.cancelled ?? false,
    promise: options.overdue === undefined ? null : { overdue: options.overdue },
  };
}

const names = (rows: ListedOrder[]) => rows.map((row) => row.order.person.name);

describe('filterAndSort', () => {
  const rows = [
    listed('Bruno', 4500),
    listed('Ana', 1000, { overdue: false }),
    listed('Caio', 0),
    listed('Davi', 500, { overdue: true }),
    listed('Élida', 4500, { cancelled: true }),
  ];

  it('sorts by name and hides cancelled orders by default', () => {
    expect(names(filterAndSort(rows, {}))).toEqual(['Ana', 'Bruno', 'Caio', 'Davi']);
    expect(names(filterAndSort(rows, { includeCancelled: true }))).toContain('Élida');
  });

  it('orders the collection list by overdue promise, then amount due (RN-22)', () => {
    expect(names(filterAndSort(rows, { status: 'owing', sort: 'collection' }))).toEqual(['Davi', 'Bruno', 'Ana']);
  });

  it('filters by status and promise', () => {
    expect(names(filterAndSort(rows, { status: 'paid' }))).toEqual(['Caio']);
    expect(names(filterAndSort(rows, { status: 'partial' }))).toEqual(['Ana', 'Davi']);
    expect(names(filterAndSort(rows, { hasPromise: true }))).toEqual(['Ana', 'Davi']);
  });

  it('searches the name and the "for whom", without accents (RN-26)', () => {
    const withKid = listed('Fernanda', 0, { items: [item({ forWhom: 'Lúcas' })] });
    expect(names(filterAndSort([...rows, withKid], { search: 'lucas' }))).toEqual(['Fernanda']);
    expect(names(filterAndSort(rows, { search: 'ELIDA', includeCancelled: true }))).toEqual(['Élida']);
  });

  it('keeps only orders with an active item still to deliver', () => {
    const delivered = listed('Gabi', 0, {
      items: [item({ delivery: { pickedUpBy: 'Gabi', deliveredAt: new Date(), deliveredBy: { id: 'u', name: 'U' } } }), item({ status: 'cancelled' })],
    });
    expect(names(filterAndSort([delivered, listed('Hugo', 0)], { pendingDelivery: true }))).toEqual(['Hugo']);
  });
});
