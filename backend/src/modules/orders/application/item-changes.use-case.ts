import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/domain/domain-error.js';
import type { User } from '../../auth/domain/user.js';
import type { Order } from '../domain/order.js';
import { assertItemChangeable } from '../domain/order-rules.js';
import { itemNotFound, personNotFound } from './order-errors.js';
import { OrderQueries } from './order-queries.use-case.js';
import { OrdersStore, type LockedOrder } from './ports/orders-store.js';

function findItem(order: LockedOrder | null, itemId: string) {
  const item = order?.items.find((row) => row.id === itemId);
  if (!order || !item) throw itemNotFound();
  return { order, item };
}

/** Cancel (RN-12) and transfer (RN-13) an item, keeping its history. */
@Injectable()
export class ItemChangesUseCase {
  constructor(
    private readonly store: OrdersStore,
    private readonly orders: OrderQueries,
  ) {}

  async cancel(itemId: string, reason: string | null, user: User): Promise<Order> {
    const orderId = await this.store.transaction(async (tx) => {
      const { order, item } = findItem(await tx.lockOrderOfItem(itemId), itemId);
      assertItemChangeable(item);
      await tx.cancelItem(itemId, user.id, reason);
      return order.id;
    });
    return this.orders.get(orderId);
  }

  /**
   * The original becomes "transferred" and an equal active copy, with the same value,
   * goes to the target person's order in the same batch. Payments stay where they
   * were made, so the payer may be left with credit.
   */
  async transfer(itemId: string, targetPersonId: string, user: User): Promise<{ from: Order; to: Order }> {
    if (!(await this.store.personExists(targetPersonId))) throw personNotFound();
    const { fromId, toId } = await this.store.transaction(async (tx) => {
      const { order, item } = findItem(await tx.lockOrderOfItem(itemId), itemId);
      assertItemChangeable(item);
      if (order.personId === targetPersonId) {
        throw new DomainError('unprocessable', 'SAME_PERSON', 'A peça já é desta pessoa.');
      }
      const target = await tx.openOrder(targetPersonId, order.batchId, user.id);
      await tx.transferItem(itemId, target.orderId, user.id);
      return { fromId: order.id, toId: target.orderId };
    });
    return { from: await this.orders.get(fromId), to: await this.orders.get(toId) };
  }
}
