import type { IsoDate } from '../../../shared/domain/calendar.js';
import type { UserRef } from '../../../shared/domain/user-ref.js';
import type { Reversal } from '../../orders/domain/order.js';

/** RN-35: money the church sent to the supplier for a batch. Voided, never edited. */
export interface Remittance {
  id: string;
  batchId: string;
  amountCents: number;
  paidOn: IsoDate;
  note: string | null;
  registeredBy: UserRef;
  createdAt: Date;
  voided: Reversal | null;
}

export function remittedCentsOf(remittances: readonly Remittance[]): number {
  return remittances.filter((remittance) => !remittance.voided).reduce((sum, remittance) => sum + remittance.amountCents, 0);
}

/** Newest first, voided ones included, for the history. */
export function newestFirst(a: Remittance, b: Remittance): number {
  return b.paidOn.localeCompare(a.paidOn) || b.createdAt.getTime() - a.createdAt.getTime();
}
