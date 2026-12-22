import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import type { UserRef } from '../../../shared/domain/user-ref.js';
import { fromDbDate } from '../../../shared/prisma/dates.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { OrderReader } from '../application/ports/order-reader.js';
import type { Item, Order, Payment, Reversal } from '../domain/order.js';

const ORDER_INCLUDE = {
  person: { select: { id: true, name: true, phone: true } },
  batch: { select: { id: true, number: true } },
  items: { orderBy: { seq: 'asc' } },
  payments: { orderBy: { createdAt: 'desc' } },
  promise: true,
} satisfies Prisma.OrderInclude;

type OrderRow = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;
type ItemRow = OrderRow['items'][number];

/** Where a transferred item went: its copy's order and person. */
type TransferTargets = Map<string, { orderId: string; person: UserRef }>;

const UNKNOWN_USER = 'Usuário removido';

@Injectable()
export class PrismaOrderReader extends OrderReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(orderId: string): Promise<Order | null> {
    // Only orders of the active campaign, like every other read and write.
    const row = await this.prisma.order.findFirst({ where: { id: orderId, batch: { campaign: { active: true } } }, include: ORDER_INCLUDE });
    if (!row) return null;
    const [order] = await this.toOrders([row]);
    return order ?? null;
  }

  async findAll(campaignId: string, batchId?: string): Promise<Order[]> {
    const rows = await this.prisma.order.findMany({
      where: { batch: { campaignId, ...(batchId ? { id: batchId } : {}) } },
      include: ORDER_INCLUDE,
    });
    return this.toOrders(rows);
  }

  private async toOrders(rows: OrderRow[]): Promise<Order[]> {
    const users = await this.userNames();
    const targets = await this.transferTargets(rows);
    const ref = (id: string): UserRef => ({ id, name: users.get(id) ?? UNKNOWN_USER });
    const reversal = (at: Date | null, by: string | null, reason: string | null): Reversal | null =>
      at && by ? { at, by: ref(by), reason } : null;

    const toItem = (item: ItemRow): Item => {
      const target = item.transferToItemId ? targets.get(item.transferToItemId) : undefined;
      return {
        id: item.id,
        garmentTypeId: item.garmentTypeId,
        colorId: item.colorId,
        size: item.size,
        kids: item.kids,
        amountCents: item.amountCents,
        forWhom: item.forWhom,
        status: item.status,
        delivery:
          item.deliveredAt && item.deliveredBy
            ? { pickedUpBy: item.pickedUpBy ?? '', deliveredAt: item.deliveredAt, deliveredBy: ref(item.deliveredBy) }
            : null,
        cancellation: reversal(item.cancelledAt, item.cancelledBy, item.cancelReason),
        transfer:
          item.transferredAt && item.transferredBy && target
            ? { at: item.transferredAt, by: ref(item.transferredBy), toPerson: target.person, toOrderId: target.orderId }
            : null,
      };
    };

    const toPayment = (payment: OrderRow['payments'][number]): Payment => ({
      id: payment.id,
      amountCents: payment.amountCents,
      paidOn: fromDbDate(payment.paidOn),
      method: payment.method,
      note: payment.note,
      receivedBy: ref(payment.receivedBy),
      createdAt: payment.createdAt,
      voided: reversal(payment.voidedAt, payment.voidedBy, payment.voidReason),
    });

    return rows.map((row) => ({
      id: row.id,
      person: row.person,
      batch: row.batch,
      note: row.note,
      createdAt: row.createdAt,
      createdBy: ref(row.createdBy),
      items: row.items.map(toItem),
      payments: row.payments.map(toPayment),
      promise: row.promise
        ? { dueOn: fromDbDate(row.promise.dueOn), note: row.promise.note, createdBy: ref(row.promise.createdBy) }
        : null,
    }));
  }

  /** The team is small: one query for every name is cheaper than a join per field. */
  private async userNames(): Promise<Map<string, string>> {
    const users = await this.prisma.user.findMany({ select: { id: true, name: true } });
    return new Map(users.map((user) => [user.id, user.name]));
  }

  private async transferTargets(rows: OrderRow[]): Promise<TransferTargets> {
    const copyIds = rows.flatMap((row) => row.items.flatMap((item) => (item.transferToItemId ? [item.transferToItemId] : [])));
    if (copyIds.length === 0) return new Map();
    const copies = await this.prisma.item.findMany({
      where: { id: { in: copyIds } },
      select: { id: true, order: { select: { id: true, person: { select: { id: true, name: true } } } } },
    });
    return new Map(copies.map((copy) => [copy.id, { orderId: copy.order.id, person: copy.order.person }]));
  }
}
