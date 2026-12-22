import type { IsoDate } from '../../../shared/domain/calendar.js';
import type { UserRef } from '../../../shared/domain/user-ref.js';

export const ITEM_STATUSES = ['active', 'cancelled', 'transferred'] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const PAYMENT_METHODS = ['pix', 'cash', 'card', 'other'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Who undid or cancelled something, when and why (RN-32). */
export interface Reversal {
  at: Date;
  by: UserRef;
  reason: string | null;
}

export interface Delivery {
  pickedUpBy: string;
  deliveredAt: Date;
  deliveredBy: UserRef;
}

export interface Transfer {
  at: Date;
  by: UserRef;
  toPerson: UserRef;
  toOrderId: string;
}

export interface Item {
  id: string;
  garmentTypeId: string;
  colorId: string;
  size: string;
  kids: boolean;
  amountCents: number;
  forWhom: string | null;
  status: ItemStatus;
  delivery: Delivery | null;
  cancellation: Reversal | null;
  transfer: Transfer | null;
}

export interface Payment {
  id: string;
  /** Negative for a refund (RN-16). */
  amountCents: number;
  paidOn: IsoDate;
  method: PaymentMethod;
  note: string | null;
  receivedBy: UserRef;
  createdAt: Date;
  voided: Reversal | null;
}

export interface PaymentPromise {
  dueOn: IsoDate;
  note: string | null;
  createdBy: UserRef;
}

/** An order with everything the screens show about it. */
export interface Order {
  id: string;
  person: { id: string; name: string; phone: string | null };
  batch: { id: string; number: number };
  note: string | null;
  createdAt: Date;
  createdBy: UserRef;
  items: Item[];
  payments: Payment[];
  promise: PaymentPromise | null;
}
