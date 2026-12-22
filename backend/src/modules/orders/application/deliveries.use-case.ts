import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/domain/domain-error.js';
import { submissionGuard } from '../../../shared/submission-guard/submission-claims.js';
import type { User } from '../../auth/domain/user.js';
import type { Order } from '../domain/order.js';
import { assertDeliverable } from '../domain/order-rules.js';
import { itemNotFound, orderNotFound, STATUS_OK } from './order-errors.js';
import { OrderQueries } from './order-queries.use-case.js';
import { OrdersStore } from './ports/orders-store.js';

/** RN-23 to RN-25. Delivering with money still due is allowed (RN-24). */
@Injectable()
export class DeliveriesUseCase {
  constructor(
    private readonly store: OrdersStore,
    private readonly orders: OrderQueries,
  ) {}

  async deliver(orderId: string, itemIds: string[], pickedUpBy: string, user: User, idempotencyKey: string | null = null): Promise<Order> {
    const uniqueIds = [...new Set(itemIds)].sort();
    const guard = submissionGuard(idempotencyKey, 'deliveries:register', user.id, orderId, uniqueIds, pickedUpBy);

    await this.store.transaction(async (tx) => {
      if (await tx.claim(guard)) return;
      const order = await tx.lockOrder(orderId);
      if (!order) throw orderNotFound();
      assertDeliverable(uniqueIds, order.items);
      await tx.deliverItems(uniqueIds, pickedUpBy, user.id);
      await tx.complete(guard, { resourceId: orderId, status: STATUS_OK });
    });
    return this.orders.get(orderId);
  }

  async undo(itemId: string): Promise<Order> {
    const orderId = await this.store.transaction(async (tx) => {
      const order = await tx.lockOrderOfItem(itemId);
      const item = order?.items.find((row) => row.id === itemId);
      if (!order || !item) throw itemNotFound();
      if (!item.delivered) throw new DomainError('conflict', 'NOT_DELIVERED', 'Esta peça ainda não foi entregue.');
      await tx.undoDelivery(itemId);
      return order.id;
    });
    return this.orders.get(orderId);
  }
}
