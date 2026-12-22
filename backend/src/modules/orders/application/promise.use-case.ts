import { Injectable } from '@nestjs/common';
import type { IsoDate } from '../../../shared/domain/calendar.js';
import { DomainError, ValidationError } from '../../../shared/domain/domain-error.js';
import { Clock } from '../../../shared/time/clock.js';
import type { User } from '../../auth/domain/user.js';
import type { Order } from '../domain/order.js';
import { calculateTotals } from '../domain/totals.js';
import { orderNotFound } from './order-errors.js';
import { OrderQueries } from './order-queries.use-case.js';
import { OrdersStore } from './ports/orders-store.js';

/** RN-21: one promise per order, "pays on this day". */
@Injectable()
export class PromiseUseCase {
  constructor(
    private readonly store: OrdersStore,
    private readonly orders: OrderQueries,
    private readonly clock: Clock,
  ) {}

  async set(orderId: string, dueOn: IsoDate, note: string | null, user: User): Promise<Order> {
    if (dueOn < this.clock.today()) throw new ValidationError({ dueOn: 'Escolha hoje ou uma data futura.' });
    await this.store.transaction(async (tx) => {
      const order = await tx.lockOrder(orderId);
      if (!order) throw orderNotFound();
      if (calculateTotals(order.items, order.payments).status === 'paid') {
        throw new DomainError('unprocessable', 'ORDER_ALREADY_PAID', 'Este pedido já está pago.');
      }
      await tx.savePromise(orderId, { dueOn, note, createdBy: user.id });
    });
    return this.orders.get(orderId);
  }

  async clear(orderId: string): Promise<Order> {
    await this.store.transaction(async (tx) => {
      if (!(await tx.lockOrder(orderId))) throw orderNotFound();
      await tx.deletePromise(orderId);
    });
    return this.orders.get(orderId);
  }
}
