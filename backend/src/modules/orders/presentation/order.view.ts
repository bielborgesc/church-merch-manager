import { BUSINESS_TIME_ZONE, instantIn, type IsoDate } from '../../../shared/domain/calendar.js';
import type { Item, Order, Payment, Reversal } from '../domain/order.js';
import { calculateTotals, isCancelled, lastPaymentOn, visiblePromise } from '../domain/totals.js';

/** Instants leave as ISO 8601 with the São Paulo offset (contract, section 1). */
export const instant = (date: Date) => instantIn(BUSINESS_TIME_ZONE, date);

const reversalView = (reversal: Reversal | null) =>
  reversal ? { at: instant(reversal.at), by: reversal.by, reason: reversal.reason } : null;

function itemView(item: Item) {
  return {
    id: item.id,
    garmentTypeId: item.garmentTypeId,
    colorId: item.colorId,
    size: item.size,
    kids: item.kids,
    amountCents: item.amountCents,
    forWhom: item.forWhom,
    status: item.status,
    delivery: item.delivery
      ? { pickedUpBy: item.delivery.pickedUpBy, deliveredAt: instant(item.delivery.deliveredAt), deliveredBy: item.delivery.deliveredBy }
      : null,
    cancellation: reversalView(item.cancellation),
    transfer: item.transfer
      ? { at: instant(item.transfer.at), by: item.transfer.by, toPerson: item.transfer.toPerson, toOrderId: item.transfer.toOrderId }
      : null,
  };
}

function paymentView(payment: Payment) {
  return {
    id: payment.id,
    amountCents: payment.amountCents,
    paidOn: payment.paidOn,
    method: payment.method,
    note: payment.note,
    receivedBy: payment.receivedBy,
    createdAt: instant(payment.createdAt),
    voided: reversalView(payment.voided),
  };
}

/** OrderSummary of the contract, with every total calculated (RN-17). */
export function toOrderSummary(order: Order, today: IsoDate) {
  const totals = calculateTotals(order.items, order.payments);
  return {
    id: order.id,
    person: order.person,
    batch: order.batch,
    items: order.items.map(itemView),
    totals,
    promise: visiblePromise(order.promise, totals, today),
    lastPaymentOn: lastPaymentOn(order.payments),
    cancelled: isCancelled(order),
    createdAt: instant(order.createdAt),
  };
}

/** OrderDetail: the summary plus note, payments (newest first) and author. */
export function toOrderDetail(order: Order, today: IsoDate) {
  return {
    ...toOrderSummary(order, today),
    note: order.note,
    payments: order.payments.map(paymentView),
    createdBy: order.createdBy,
  };
}
