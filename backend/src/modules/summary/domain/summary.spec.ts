import { describe, expect, it } from 'vitest';
import type { Item, Order, Payment } from '../../orders/domain/order.js';
import { overviewOf } from './summary.js';

const catalog = {
  garmentTypes: [{ id: 't-normal' }, { id: 't-dress' }] as never,
  colors: [{ id: 'c-sand' }, { id: 'c-ocean' }] as never,
  adultSizes: ['P', 'M', 'G'],
  kidsSizes: ['4', '8'],
};

const item = (overrides: Partial<Item> = {}): Item => ({
  id: 'i',
  garmentTypeId: 't-normal',
  colorId: 'c-sand',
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

const payment = (amountCents: number) => ({ amountCents, voided: null }) as Payment;
const order = (items: Item[], payments: Payment[] = []) => ({ items, payments }) as Order;

describe('overviewOf (RN-27, RN-28)', () => {
  it('counts people by status, leaving cancelled orders out', () => {
    const overview = overviewOf(
      [
        order([item()], [payment(4500)]),
        order([item()], [payment(1000)]),
        order([item()]),
        order([item({ status: 'cancelled' })], [payment(4500)]),
      ],
      catalog,
    );
    expect(overview.people).toEqual({ paid: 1, partial: 1, unpaid: 1 });
  });

  it('adds up the money of every order, the credit of a cancelled one included', () => {
    const overview = overviewOf([order([item()], [payment(1000)]), order([item({ status: 'cancelled' })], [payment(4500)])], catalog);
    expect(overview.money).toEqual({ soldCents: 4500, paidCents: 5500, dueCents: 3500, creditCents: 4500 });
  });

  it('counts sold and delivered active items', () => {
    const delivered = item({ delivery: { pickedUpBy: 'Ana', deliveredAt: new Date(), deliveredBy: { id: 'u', name: 'U' } } });
    const overview = overviewOf([order([item(), delivered, item({ status: 'transferred' })])], catalog);
    expect(overview.items).toEqual({ sold: 2, delivered: 1 });
  });

  it('builds the grid in type → color → adult before kids order, sizes in catalog order', () => {
    const overview = overviewOf(
      [
        order([
          item({ garmentTypeId: 't-dress', size: 'P' }),
          item({ colorId: 'c-ocean', kids: true, size: '8' }),
          item({ colorId: 'c-ocean', kids: true, size: '4' }),
          item({ size: 'G' }),
          item({ size: 'P' }),
          item({ kids: true, size: '4' }),
          item({ colorId: 'c-ocean', size: 'M', status: 'cancelled' }),
        ]),
      ],
      catalog,
    );
    expect(overview.grid.rows).toEqual([
      { garmentTypeId: 't-normal', colorId: 'c-sand', kids: false, counts: { P: 1, G: 1 }, total: 2 },
      { garmentTypeId: 't-normal', colorId: 'c-sand', kids: true, counts: { '4': 1 }, total: 1 },
      { garmentTypeId: 't-normal', colorId: 'c-ocean', kids: true, counts: { '4': 1, '8': 1 }, total: 2 },
      { garmentTypeId: 't-dress', colorId: 'c-sand', kids: false, counts: { P: 1 }, total: 1 },
    ]);
    expect(Object.keys(overview.grid.rows[0]!.counts)).toEqual(['P', 'G']);
    expect(overview.grid.total).toBe(6);
  });
});
