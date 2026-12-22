import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { toDbDate } from '../../../shared/prisma/dates.js';
import { PrismaService, type PrismaTransaction } from '../../../shared/prisma/prisma.service.js';
import { prismaSubmissionClaims } from '../../../shared/submission-guard/prisma-submission-claims.js';
import { OrdersStore, type LockedOrder, type OrdersTransaction } from '../application/ports/orders-store.js';

@Injectable()
export class PrismaOrdersStore extends OrdersStore {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  transaction<T>(work: (tx: OrdersTransaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(ordersTransaction(tx)));
  }

  async personExists(personId: string): Promise<boolean> {
    return (await this.prisma.person.count({ where: { id: personId } })) > 0;
  }
}

/**
 * Locks the order row (SELECT … FOR UPDATE) and reads what the rules need. Only an
 * order of the active campaign is found: an id from an old campaign is unknown here,
 * whatever the caller checked before (defense in depth).
 */
async function lock(tx: PrismaTransaction, orderId: string | undefined): Promise<LockedOrder | null> {
  if (!orderId) return null;
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT o.id FROM orders o
    JOIN batches b ON b.id = o.batch_id
    JOIN campaigns c ON c.id = b.campaign_id AND c.active
    WHERE o.id = ${orderId}::uuid
    FOR UPDATE OF o`;
  if (locked.length === 0) return null;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      personId: true,
      batchId: true,
      items: { select: { id: true, status: true, amountCents: true, deliveredAt: true } },
      payments: { select: { id: true, amountCents: true, voidedAt: true } },
    },
  });
  return {
    id: order.id,
    personId: order.personId,
    batchId: order.batchId,
    items: order.items.map((item) => ({
      id: item.id,
      status: item.status,
      amountCents: item.amountCents,
      delivered: item.deliveredAt !== null,
    })),
    payments: order.payments.map((payment) => ({ id: payment.id, amountCents: payment.amountCents, voided: payment.voidedAt !== null })),
  };
}

/** Exported for the order requests, which open orders inside their own transaction. */
export function ordersTransaction(tx: PrismaTransaction): OrdersTransaction {
  return {
    ...prismaSubmissionClaims(tx),

    lockOrder: (orderId) => lock(tx, orderId),

    async lockOrderOfItem(itemId) {
      const item = await tx.item.findUnique({ where: { id: itemId }, select: { orderId: true } });
      return lock(tx, item?.orderId);
    },

    async lockOrderOfPayment(paymentId) {
      const payment = await tx.payment.findUnique({ where: { id: paymentId }, select: { orderId: true } });
      return lock(tx, payment?.orderId);
    },

    async openOrder(personId, batchId, userId) {
      // One statement, safe under concurrency: the unique (person, batch) index makes
      // a concurrent insert wait and then update. xmax = 0 means the row is new.
      // DO UPDATE (instead of DO NOTHING) also locks the existing row.
      const [row] = await tx.$queryRaw<{ id: string; created: boolean }[]>`
        INSERT INTO orders (id, person_id, batch_id, created_by)
        VALUES (${randomUUID()}::uuid, ${personId}::uuid, ${batchId}::uuid, ${userId}::uuid)
        ON CONFLICT (person_id, batch_id) DO UPDATE SET person_id = EXCLUDED.person_id
        RETURNING id, (xmax = 0) AS created`;
      if (!row) throw new Error('Order upsert returned no row');
      return { orderId: row.id, created: row.created };
    },

    async setNote(orderId, note) {
      await tx.order.update({ where: { id: orderId }, data: { note } });
    },

    async addItems(orderId, items, userId) {
      await tx.item.createMany({
        data: items.map((item) => ({
          orderId,
          garmentTypeId: item.garmentTypeId,
          colorId: item.colorId,
          size: item.size,
          kids: item.kids,
          amountCents: item.amountCents,
          forWhom: item.forWhom,
          createdBy: userId,
        })),
      });
    },

    async cancelItem(itemId, userId, reason) {
      await tx.item.update({
        where: { id: itemId, status: 'active', deliveredAt: null },
        data: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: userId, cancelReason: reason },
      });
    },

    async transferItem(itemId, targetOrderId, userId) {
      const original = await tx.item.findUniqueOrThrow({ where: { id: itemId } });
      const copy = await tx.item.create({
        data: {
          orderId: targetOrderId,
          garmentTypeId: original.garmentTypeId,
          colorId: original.colorId,
          size: original.size,
          kids: original.kids,
          amountCents: original.amountCents,
          forWhom: original.forWhom,
          createdBy: userId,
        },
        select: { id: true },
      });
      await tx.item.update({
        where: { id: itemId, status: 'active', deliveredAt: null },
        data: { status: 'transferred', transferredAt: new Date(), transferredBy: userId, transferToItemId: copy.id },
      });
    },

    async deliverItems(itemIds, pickedUpBy, userId) {
      const { count } = await tx.item.updateMany({
        where: { id: { in: [...itemIds] }, status: 'active', deliveredAt: null },
        data: { deliveredAt: new Date(), deliveredBy: userId, pickedUpBy },
      });
      if (count !== itemIds.length) throw new Error('Delivery changed fewer items than checked');
    },

    async undoDelivery(itemId) {
      await tx.item.update({
        where: { id: itemId, deliveredAt: { not: null } },
        data: { deliveredAt: null, deliveredBy: null, pickedUpBy: null },
      });
    },

    async addPayment(payment) {
      await tx.payment.create({ data: { ...payment, paidOn: toDbDate(payment.paidOn) } });
    },

    async voidPayment(paymentId, userId, reason) {
      await tx.payment.update({
        where: { id: paymentId, voidedAt: null },
        data: { voidedAt: new Date(), voidedBy: userId, voidReason: reason },
      });
    },

    async savePromise(orderId, promise) {
      const data = { dueOn: toDbDate(promise.dueOn), note: promise.note, createdBy: promise.createdBy, createdAt: new Date() };
      await tx.paymentPromise.upsert({ where: { orderId }, update: data, create: { ...data, orderId } });
    },

    async deletePromise(orderId) {
      await tx.paymentPromise.deleteMany({ where: { orderId } });
    },
  };
}
