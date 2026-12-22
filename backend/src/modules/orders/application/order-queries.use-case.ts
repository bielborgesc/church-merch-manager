import { Injectable } from '@nestjs/common';
import { Clock } from '../../../shared/time/clock.js';
import { GetCurrentCampaignUseCase } from '../../campaign/application/get-current-campaign.use-case.js';
import type { Order } from '../domain/order.js';
import { filterAndSort, type ListedOrder, type OrderFilters } from '../domain/order-list.js';
import { calculateTotals, isCancelled, visiblePromise } from '../domain/totals.js';
import { orderNotFound } from './order-errors.js';
import { OrderReader } from './ports/order-reader.js';

@Injectable()
export class OrderQueries {
  constructor(
    private readonly reader: OrderReader,
    private readonly campaigns: GetCurrentCampaignUseCase,
    private readonly clock: Clock,
  ) {}

  async get(orderId: string): Promise<Order> {
    const order = await this.reader.findById(orderId);
    if (!order) throw orderNotFound();
    return order;
  }

  /** GET /orders: the active campaign's orders, filtered and sorted. */
  async list(filters: OrderFilters & { batchId?: string }): Promise<Order[]> {
    const campaign = await this.campaigns.execute();
    const today = this.clock.today();
    const orders = await this.reader.findAll(campaign.id, filters.batchId);
    const listed = orders.map((order): ListedOrder => {
      const totals = calculateTotals(order.items, order.payments);
      return { order, totals, cancelled: isCancelled(order), promise: visiblePromise(order.promise, totals, today) };
    });
    return filterAndSort(listed, filters).map((row) => row.order);
  }
}
