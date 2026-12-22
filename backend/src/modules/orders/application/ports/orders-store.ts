import type { IsoDate } from '../../../../shared/domain/calendar.js';
import type { SubmissionClaims } from '../../../../shared/submission-guard/submission-claims.js';
import type { ItemStatus, PaymentMethod } from '../../domain/order.js';
import type { PricedItem } from '../../domain/order-rules.js';

/** What the write rules need to know about a locked order. */
export interface LockedOrder {
  id: string;
  personId: string;
  batchId: string;
  items: { id: string; status: ItemStatus; amountCents: number; delivered: boolean }[];
  payments: { id: string; amountCents: number; voided: boolean }[];
}

export interface NewPayment {
  orderId: string;
  amountCents: number;
  paidOn: IsoDate;
  method: PaymentMethod;
  note: string | null;
  receivedBy: string;
}

/**
 * Writes to orders, inside one transaction. Every lock* method locks the order row
 * until the end, so concurrent writes to the same order run one after the other.
 */
export interface OrdersTransaction extends SubmissionClaims {
  lockOrder(orderId: string): Promise<LockedOrder | null>;
  lockOrderOfItem(itemId: string): Promise<LockedOrder | null>;
  lockOrderOfPayment(paymentId: string): Promise<LockedOrder | null>;

  /** RN-08: the order of this person in this batch, created if missing, and locked. */
  openOrder(personId: string, batchId: string, userId: string): Promise<{ orderId: string; created: boolean }>;
  setNote(orderId: string, note: string): Promise<void>;
  addItems(orderId: string, items: readonly PricedItem[], userId: string): Promise<void>;

  cancelItem(itemId: string, userId: string, reason: string | null): Promise<void>;
  /** Copies the item into the target order and marks the original as transferred. */
  transferItem(itemId: string, targetOrderId: string, userId: string): Promise<void>;

  deliverItems(itemIds: readonly string[], pickedUpBy: string, userId: string): Promise<void>;
  undoDelivery(itemId: string): Promise<void>;

  addPayment(payment: NewPayment): Promise<void>;
  voidPayment(paymentId: string, userId: string, reason: string | null): Promise<void>;

  savePromise(orderId: string, promise: { dueOn: IsoDate; note: string | null; createdBy: string }): Promise<void>;
  deletePromise(orderId: string): Promise<void>;
}

export abstract class OrdersStore {
  abstract transaction<T>(work: (tx: OrdersTransaction) => Promise<T>): Promise<T>;

  abstract personExists(personId: string): Promise<boolean>;
}
