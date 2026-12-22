import { Injectable } from '@nestjs/common';
import { submissionGuard } from '../../../shared/submission-guard/submission-claims.js';
import { Clock } from '../../../shared/time/clock.js';
import type { User } from '../../auth/domain/user.js';
import { GetCurrentCampaignUseCase } from '../../campaign/application/get-current-campaign.use-case.js';
import { currentBatchOf } from '../../campaign/domain/campaign.js';
import type { Order } from '../domain/order.js';
import { assertBatchAllowed, chooseBatch, priceItems, type NewItem } from '../domain/order-rules.js';
import { orderNotFound, personNotFound, STATUS_CREATED, STATUS_OK } from './order-errors.js';
import { OrderQueries } from './order-queries.use-case.js';
import { OrdersStore } from './ports/orders-store.js';

export interface PlaceOrderInput {
  personId: string;
  batchId: string | null;
  note: string | null;
  items: NewItem[];
}

/** POST /orders and POST /orders/:id/items (RN-03, RN-08, RN-09). */
@Injectable()
export class PlaceOrderUseCase {
  constructor(
    private readonly store: OrdersStore,
    private readonly orders: OrderQueries,
    private readonly campaigns: GetCurrentCampaignUseCase,
    private readonly clock: Clock,
  ) {}

  /** Creates the order, or adds the items to the one the person already has in the batch. */
  async place(input: PlaceOrderInput, user: User, idempotencyKey: string | null = null): Promise<{ order: Order; created: boolean }> {
    const campaign = await this.campaigns.execute();
    const batch = chooseBatch(campaign, input.batchId, user.role, this.clock.today());
    const items = priceItems(input.items, campaign, batch);
    if (!(await this.store.personExists(input.personId))) throw personNotFound();

    const guard = submissionGuard(idempotencyKey, 'orders:place', user.id, input.personId, batch.id, input.note, input.items);
    const outcome = await this.store.transaction(async (tx) => {
      const earlier = await tx.claim(guard);
      if (earlier) return { orderId: earlier.resourceId, created: earlier.status === STATUS_CREATED };

      const { orderId, created } = await tx.openOrder(input.personId, batch.id, user.id);
      if (input.note) await tx.setNote(orderId, input.note);
      await tx.addItems(orderId, items, user.id);
      await tx.complete(guard, { resourceId: orderId, status: created ? STATUS_CREATED : STATUS_OK });
      return { orderId, created };
    });
    return { order: await this.orders.get(outcome.orderId), created: outcome.created };
  }

  async addItems(orderId: string, newItems: NewItem[], user: User, idempotencyKey: string | null = null): Promise<Order> {
    const campaign = await this.campaigns.execute();
    const existing = await this.orders.get(orderId);
    const batch = campaign.batches.find((row) => row.id === existing.batch.id);
    if (!batch) throw orderNotFound();
    assertBatchAllowed(batch, currentBatchOf(campaign.batches, this.clock.today()), user.role);
    const items = priceItems(newItems, campaign, batch);

    const guard = submissionGuard(idempotencyKey, 'orders:add-items', user.id, orderId, newItems);
    await this.store.transaction(async (tx) => {
      if (await tx.claim(guard)) return;
      if (!(await tx.lockOrder(orderId))) throw orderNotFound();
      await tx.addItems(orderId, items, user.id);
      await tx.complete(guard, { resourceId: orderId, status: STATUS_OK });
    });
    return this.orders.get(orderId);
  }
}
