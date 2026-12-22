import { DomainError, notFound } from '../../../shared/domain/domain-error.js';
import type { UserRef } from '../../../shared/domain/user-ref.js';
import type { PricedItem } from '../../orders/domain/order-rules.js';

export type OrderRequestStatus = 'pending' | 'confirmed' | 'declined';

export interface Decision {
  at: Date;
  by: UserRef;
  orderId: string | null;
  reason: string | null;
}

/** RN-40: an order sent from the public page, waiting for the team. */
export interface OrderRequest {
  id: string;
  code: string;
  name: string;
  phone: string;
  batch: { id: string; number: number; endsOn: string };
  items: PricedItem[];
  createdAt: Date;
  status: OrderRequestStatus;
  decision: Decision | null;
}

/** Two people of the team may open the same request; only the first decides. */
export function assertPending(request: Pick<OrderRequest, 'status'>): void {
  if (request.status !== 'pending') {
    throw new DomainError('conflict', 'ALREADY_DECIDED', 'Alguém já confirmou ou recusou este pedido.');
  }
}

export interface PersonChoice {
  /** The person the team picked, or null to register the one who ordered. */
  personId: string | null;
  personExists: boolean;
  /** Someone already registered with the request's phone. */
  phoneOwnerId: string | null;
}

/**
 * RN-41: join the chosen person, or register a new one. A new person with a phone
 * that someone already has is refused: the screen offers to join them instead.
 */
export function choosePerson(choice: PersonChoice): { join: string } | { create: true } {
  if (choice.personId) {
    if (!choice.personExists) throw notFound('Pessoa não encontrada.');
    return { join: choice.personId };
  }
  if (choice.phoneOwnerId) {
    throw new DomainError('conflict', 'PHONE_IN_USE', 'Este telefone já está no cadastro de outra pessoa. Junte ao cadastro dela.', {
      personId: choice.phoneOwnerId,
    });
  }
  return { create: true };
}

export interface PendingTotals {
  orders: number;
  items: number;
  totalCents: number;
}

/** RN-40: what waits for confirmation, counted apart from every other number. */
export function pendingTotals(requests: readonly Pick<OrderRequest, 'status' | 'items'>[]): PendingTotals {
  const pending = requests.filter((request) => request.status === 'pending');
  return {
    orders: pending.length,
    items: pending.reduce((sum, request) => sum + request.items.length, 0),
    totalCents: pending.reduce((sum, request) => sum + request.items.reduce((total, item) => total + item.amountCents, 0), 0),
  };
}
