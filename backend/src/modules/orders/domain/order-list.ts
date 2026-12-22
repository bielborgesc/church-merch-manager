import { normalizeForSearch } from '../../../shared/domain/text.js';
import type { Order } from './order.js';
import type { PaymentStatus, Totals } from './totals.js';

export type StatusFilter = PaymentStatus | 'owing';
export type OrderSort = 'name' | 'collection';

export interface OrderFilters {
  search?: string;
  status?: StatusFilter;
  hasPromise?: boolean;
  pendingDelivery?: boolean;
  includeCancelled?: boolean;
  sort?: OrderSort;
}

/** An order with what was calculated about it today. */
export interface ListedOrder {
  order: Order;
  totals: Totals;
  cancelled: boolean;
  promise: { overdue: boolean } | null;
}

/** RN-26: the person's name or the "for whom" of any item, without accents. */
function matchesSearch(order: Order, search: string): boolean {
  const term = normalizeForSearch(search);
  if (term === '') return true;
  if (normalizeForSearch(order.person.name).includes(term)) return true;
  return order.items.some((item) => item.forWhom !== null && normalizeForSearch(item.forWhom).includes(term));
}

function matchesStatus(totals: Totals, status: StatusFilter | undefined): boolean {
  if (!status) return true;
  if (status === 'owing') return totals.status !== 'paid';
  return totals.status === status;
}

function hasPendingDelivery(order: Order): boolean {
  return order.items.some((item) => item.status === 'active' && !item.delivery);
}

const byName = (a: ListedOrder, b: ListedOrder) => a.order.person.name.localeCompare(b.order.person.name, 'pt-BR');

/** RN-22: overdue promises first, then the largest amount due, then the name. */
export function byCollectionPriority(a: ListedOrder, b: ListedOrder): number {
  const overdue = Number(b.promise?.overdue ?? false) - Number(a.promise?.overdue ?? false);
  if (overdue !== 0) return overdue;
  const due = b.totals.dueCents - a.totals.dueCents;
  return due !== 0 ? due : byName(a, b);
}

/** GET /orders filters, all optional and combinable (contract, section 5). */
export function filterAndSort(orders: readonly ListedOrder[], filters: OrderFilters): ListedOrder[] {
  return orders
    .filter((row) => filters.includeCancelled === true || !row.cancelled)
    .filter((row) => matchesSearch(row.order, filters.search ?? ''))
    .filter((row) => matchesStatus(row.totals, filters.status))
    .filter((row) => !filters.hasPromise || row.promise !== null)
    .filter((row) => !filters.pendingDelivery || hasPendingDelivery(row.order))
    .sort(filters.sort === 'collection' ? byCollectionPriority : byName);
}
