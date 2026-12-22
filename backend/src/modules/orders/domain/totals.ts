import type { IsoDate } from '../../../shared/domain/calendar.js';
import type { Item, Order, Payment, PaymentPromise } from './order.js';

export type PaymentStatus = 'unpaid' | 'partial' | 'paid';

export interface Totals {
  totalCents: number;
  paidCents: number;
  dueCents: number;
  creditCents: number;
  status: PaymentStatus;
}

/** Any money entry: a payment, or the short form the write rules use. */
export interface MoneyEntry {
  amountCents: number;
  /** Truthy once voided. */
  voided: Payment['voided'] | boolean;
}

/** Only these count: a voided payment is history, not money (RN-15). */
export function validPayments<Entry extends MoneyEntry>(payments: readonly Entry[]): Entry[] {
  return payments.filter((payment) => !payment.voided);
}

export function paidCentsOf(payments: readonly MoneyEntry[]): number {
  return validPayments(payments).reduce((sum, payment) => sum + payment.amountCents, 0);
}

/**
 * RN-17: total of the active items, paid of the valid payments, what is due, the
 * credit and the status. Never typed by anyone.
 */
export function calculateTotals(
  items: readonly Pick<Item, 'status' | 'amountCents'>[],
  payments: readonly MoneyEntry[],
): Totals {
  const totalCents = items.filter((item) => item.status === 'active').reduce((sum, item) => sum + item.amountCents, 0);
  const paidCents = paidCentsOf(payments);
  return {
    totalCents,
    paidCents,
    dueCents: Math.max(totalCents - paidCents, 0),
    creditCents: Math.max(paidCents - totalCents, 0),
    status: statusOf(totalCents, paidCents),
  };
}

function statusOf(totalCents: number, paidCents: number): PaymentStatus {
  if (paidCents >= totalCents) return 'paid';
  return paidCents > 0 ? 'partial' : 'unpaid';
}

/** RN-14: an order without active items shows as cancelled. */
export function isCancelled(order: Pick<Order, 'items'>): boolean {
  return !order.items.some((item) => item.status === 'active');
}

/** RN-21: the promise disappears once the order is paid, and is overdue after its date. */
export function visiblePromise(
  promise: PaymentPromise | null,
  totals: Totals,
  today: IsoDate,
): (PaymentPromise & { overdue: boolean }) | null {
  if (!promise || totals.status === 'paid') return null;
  return { ...promise, overdue: promise.dueOn < today };
}

/** Date of the latest valid payment, or null. */
export function lastPaymentOn(payments: readonly Payment[]): IsoDate | null {
  return validPayments(payments).reduce<IsoDate | null>(
    (latest, payment) => (latest === null || payment.paidOn > latest ? payment.paidOn : latest),
    null,
  );
}
