import { describe, expect, it } from 'vitest';
import { assertPending, choosePerson, pendingTotals, type OrderRequest } from './order-request.js';

const request = (overrides: Partial<OrderRequest> = {}): OrderRequest => ({
  id: 'rq-1',
  code: 'K7QM4P',
  name: 'Ana Souza',
  phone: '00998765432',
  batch: { id: 'b-1', number: 1, endsOn: '2027-04-30' },
  items: [
    { garmentTypeId: 't-1', colorId: 'c-1', size: 'M', kids: false, forWhom: null, amountCents: 4500 },
    { garmentTypeId: 't-1', colorId: 'c-1', size: '4', kids: true, forWhom: 'Theo', amountCents: 4000 },
  ],
  createdAt: new Date('2027-04-10T12:00:00Z'),
  status: 'pending',
  decision: null,
  ...overrides,
});

describe('assertPending', () => {
  it('lets a pending request be decided once', () => {
    expect(() => assertPending(request())).not.toThrow();
  });

  it.each(['confirmed', 'declined'] as const)('answers 409 ALREADY_DECIDED when it is %s', (status) => {
    expect(() => assertPending(request({ status }))).toThrow(expect.objectContaining({ code: 'ALREADY_DECIDED', kind: 'conflict' }));
  });
});

describe('choosePerson', () => {
  it('joins the chosen person when there is one', () => {
    expect(choosePerson({ personId: 'p-7', personExists: true, phoneOwnerId: 'p-9' })).toEqual({ join: 'p-7' });
  });

  it('answers 404 for a chosen person that does not exist', () => {
    expect(() => choosePerson({ personId: 'p-7', personExists: false, phoneOwnerId: null })).toThrow(
      expect.objectContaining({ kind: 'not_found' }),
    );
  });

  it('creates a new person when nobody has the phone', () => {
    expect(choosePerson({ personId: null, personExists: false, phoneOwnerId: null })).toEqual({ create: true });
  });

  it('refuses a new person whose phone is already someone else, pointing to them', () => {
    expect(() => choosePerson({ personId: null, personExists: false, phoneOwnerId: 'p-9' })).toThrow(
      expect.objectContaining({ code: 'PHONE_IN_USE', kind: 'conflict', details: { personId: 'p-9' } }),
    );
  });
});

describe('pendingTotals', () => {
  it('counts orders, items and money of the pending ones only', () => {
    const totals = pendingTotals([request(), request({ id: 'rq-2', items: [request().items[0]!] }), request({ status: 'declined' })]);
    expect(totals).toEqual({ orders: 2, items: 3, totalCents: 13000 });
  });

  it('is zero with nothing waiting', () => {
    expect(pendingTotals([])).toEqual({ orders: 0, items: 0, totalCents: 0 });
  });
});
