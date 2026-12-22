import { Injectable } from '@nestjs/common';
import type { IsoDate } from '../../../shared/domain/calendar.js';
import { submissionGuard } from '../../../shared/submission-guard/submission-claims.js';
import { Clock } from '../../../shared/time/clock.js';
import type { User } from '../../auth/domain/user.js';
import type { Order, PaymentMethod } from '../domain/order.js';
import { assertNotFuture, assertPaymentAllowed, assertVoidAllowed } from '../domain/order-rules.js';
import { calculateTotals, paidCentsOf } from '../domain/totals.js';
import { orderNotFound, paymentNotFound, STATUS_CREATED } from './order-errors.js';
import { OrderQueries } from './order-queries.use-case.js';
import { OrdersStore } from './ports/orders-store.js';

export interface PaymentInput {
  amountCents: number;
  paidOn: IsoDate;
  method: PaymentMethod;
  note: string | null;
}

/** RN-15 and RN-16: payments are entries; a wrong one is voided, never edited. */
@Injectable()
export class PaymentsUseCase {
  constructor(
    private readonly store: OrdersStore,
    private readonly orders: OrderQueries,
    private readonly clock: Clock,
  ) {}

  async register(orderId: string, input: PaymentInput, user: User, idempotencyKey: string | null = null): Promise<Order> {
    assertNotFuture(input.paidOn, this.clock.today(), 'paidOn');
    const guard = submissionGuard(idempotencyKey, 'payments:register', user.id, orderId, input);

    await this.store.transaction(async (tx) => {
      if (await tx.claim(guard)) return;
      const order = await tx.lockOrder(orderId);
      if (!order) throw orderNotFound();
      assertPaymentAllowed(input.amountCents, paidCentsOf(order.payments));

      await tx.addPayment({ orderId, ...input, receivedBy: user.id });
      // RN-21: the promise goes away once the order is paid.
      const payments = [...order.payments, { amountCents: input.amountCents, voided: false }];
      if (calculateTotals(order.items, payments).status === 'paid') await tx.deletePromise(orderId);
      await tx.complete(guard, { resourceId: orderId, status: STATUS_CREATED });
    });
    return this.orders.get(orderId);
  }

  async void(paymentId: string, reason: string | null, user: User): Promise<Order> {
    const orderId = await this.store.transaction(async (tx) => {
      const order = await tx.lockOrderOfPayment(paymentId);
      const payment = order?.payments.find((row) => row.id === paymentId);
      if (!order || !payment) throw paymentNotFound();
      assertVoidAllowed(payment, paidCentsOf(order.payments));
      await tx.voidPayment(paymentId, user.id, reason);
      return order.id;
    });
    return this.orders.get(orderId);
  }
}
