import { describe, expect, it } from 'vitest';
import type { Payment, PaymentPromise } from './order.js';
import { calculateTotals, isCancelled, lastPaymentOn, visiblePromise } from './totals.js';

const item = (amountCents: number, status: 'active' | 'cancelled' | 'transferred' = 'active') => ({ amountCents, status });
const payment = (amountCents: number, voided = false, paidOn = '2027-04-10') =>
  ({ amountCents, paidOn, voided: voided ? { at: new Date(), by: { id: 'u', name: 'U' }, reason: null } : null }) as Payment;

describe('calculateTotals (RN-17)', () => {
  it('is unpaid with nothing paid', () => {
    expect(calculateTotals([item(4500), item(5000)], [])).toEqual({
      totalCents: 9500,
      paidCents: 0,
      dueCents: 9500,
      creditCents: 0,
      status: 'unpaid',
    });
  });

  it('is partial with part paid, and paid exactly at the total', () => {
    expect(calculateTotals([item(4500)], [payment(1)]).status).toBe('partial');
    expect(calculateTotals([item(4500)], [payment(4499)])).toMatchObject({ dueCents: 1, status: 'partial' });
    expect(calculateTotals([item(4500)], [payment(4500)])).toMatchObject({ dueCents: 0, creditCents: 0, status: 'paid' });
  });

  it('turns an overpayment into credit, never a negative due', () => {
    expect(calculateTotals([item(4500)], [payment(5000)])).toMatchObject({ dueCents: 0, creditCents: 500, status: 'paid' });
  });

  it('counts only active items and valid payments', () => {
    const totals = calculateTotals([item(4500), item(5000, 'cancelled'), item(7500, 'transferred')], [payment(4500), payment(4500, true)]);
    expect(totals).toMatchObject({ totalCents: 4500, paidCents: 4500, status: 'paid' });
  });

  it('subtracts refunds', () => {
    expect(calculateTotals([item(4500)], [payment(4500), payment(-1000)])).toMatchObject({ paidCents: 3500, dueCents: 1000, status: 'partial' });
  });

  it('gives credit to the payer of a transferred item (RN-13)', () => {
    expect(calculateTotals([item(4500, 'transferred')], [payment(4500)])).toMatchObject({
      totalCents: 0,
      creditCents: 4500,
      status: 'paid',
    });
  });
});

describe('isCancelled (RN-14)', () => {
  it('is cancelled when no item is active', () => {
    expect(isCancelled({ items: [{ status: 'cancelled' }, { status: 'transferred' }] as never })).toBe(true);
    expect(isCancelled({ items: [{ status: 'cancelled' }, { status: 'active' }] as never })).toBe(false);
  });
});

describe('visiblePromise (RN-21)', () => {
  const promise: PaymentPromise = { dueOn: '2027-04-20', note: null, createdBy: { id: 'u', name: 'U' } };
  const owing = calculateTotals([item(4500)], []);

  it('is overdue only after its day', () => {
    expect(visiblePromise(promise, owing, '2027-04-20')?.overdue).toBe(false);
    expect(visiblePromise(promise, owing, '2027-04-21')?.overdue).toBe(true);
  });

  it('disappears once the order is paid', () => {
    expect(visiblePromise(promise, calculateTotals([item(4500)], [payment(4500)]), '2027-04-10')).toBeNull();
  });
});

describe('lastPaymentOn', () => {
  it('takes the latest valid payment', () => {
    expect(lastPaymentOn([payment(100, false, '2027-04-02'), payment(100, false, '2027-04-05'), payment(100, true, '2027-04-09')])).toBe('2027-04-05');
    expect(lastPaymentOn([])).toBeNull();
  });
});
