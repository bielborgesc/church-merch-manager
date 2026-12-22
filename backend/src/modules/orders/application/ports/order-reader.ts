import type { Order } from '../../domain/order.js';

/** Reads orders as the screens show them. */
export abstract class OrderReader {
  abstract findById(orderId: string): Promise<Order | null>;

  /** Every order of the campaign, or of one batch of it. */
  abstract findAll(campaignId: string, batchId?: string): Promise<Order[]>;
}
