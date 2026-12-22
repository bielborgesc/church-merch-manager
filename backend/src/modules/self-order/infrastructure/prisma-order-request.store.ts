import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import type { UserRef } from '../../../shared/domain/user-ref.js';
import { fromDbDate } from '../../../shared/prisma/dates.js';
import { isUniqueViolation } from '../../../shared/prisma/errors.js';
import { PrismaService, type PrismaTransaction } from '../../../shared/prisma/prisma.service.js';
import { prismaSubmissionClaims } from '../../../shared/submission-guard/prisma-submission-claims.js';
import type { SubmissionGuard } from '../../../shared/submission-guard/submission-claims.js';
import { ordersTransaction } from '../../orders/infrastructure/prisma-orders.store.js';
import { OrderRequestStore, type AddOutcome, type NewOrderRequest, type RequestPage, type RequestPageQuery, type OrderRequestsTransaction } from '../application/ports/order-request-store.js';
import type { OrderRequest } from '../domain/order-request.js';

const REQUEST_INCLUDE = {
  batch: { select: { id: true, number: true, endsOn: true } },
  items: { orderBy: { position: 'asc' } },
} satisfies Prisma.OrderRequestInclude;

type RequestRow = Prisma.OrderRequestGetPayload<{ include: typeof REQUEST_INCLUDE }>;

const UNKNOWN_USER = 'Usuário removido';

const STATUS_CREATED = 201;

@Injectable()
export class PrismaOrderRequestStore extends OrderRequestStore {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(request: NewOrderRequest, guard: SubmissionGuard | null): Promise<AddOutcome> {
    const { items, ...fields } = request;
    try {
      return await this.prisma.$transaction(async (tx): Promise<AddOutcome> => {
        const claims = prismaSubmissionClaims(tx);
        const earlier = guard ? await claims.claim(guard) : null;
        if (earlier) return { kind: 'repeated', requestId: earlier.resourceId };
        const { id } = await tx.orderRequest.create({
          data: { ...fields, items: { create: items.map((item, position) => ({ ...item, position })) } },
          select: { id: true },
        });
        if (guard) await claims.complete(guard, { resourceId: id, status: STATUS_CREATED });
        return { kind: 'added', requestId: id };
      });
    } catch (error) {
      // The only unique key a new request can hit is (campaign, code).
      if (isUniqueViolation(error)) return { kind: 'code_taken' };
      throw error;
    }
  }

  countPending(campaignId: string): Promise<number> {
    return this.prisma.orderRequest.count({ where: { campaignId, status: 'pending' } });
  }

  async findById(requestId: string, campaignId: string): Promise<OrderRequest | null> {
    return findOne(this.prisma, requestId, campaignId);
  }

  async findPage(campaignId: string, { status, limit, after }: RequestPageQuery): Promise<RequestPage> {
    const where = { campaignId, status };
    const [rows, total] = await Promise.all([
      this.prisma.orderRequest.findMany({
        where,
        include: REQUEST_INCLUDE,
        // id breaks ties, so the order is total and no row is skipped or repeated.
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        // Prisma compares against the cursor row itself, at full timestamp precision.
        ...(after ? { cursor: { id: after }, skip: 1 } : {}),
        take: limit + 1,
      }),
      this.prisma.orderRequest.count({ where }),
    ]);
    const page = rows.slice(0, limit);
    const nextAfter = rows.length > limit ? (page.at(-1)?.id ?? null) : null;
    return { requests: await toRequests(this.prisma, page), nextAfter, total };
  }

  async findAll(campaignId: string, filter: { status?: OrderRequest['status']; batchId?: string }): Promise<OrderRequest[]> {
    const rows = await this.prisma.orderRequest.findMany({
      where: { campaignId, status: filter.status, batchId: filter.batchId },
      include: REQUEST_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    return toRequests(this.prisma, rows);
  }

  transaction<T>(work: (tx: OrderRequestsTransaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(requestsTransaction(tx)));
  }
}

function requestsTransaction(tx: PrismaTransaction): OrderRequestsTransaction {
  const orders = ordersTransaction(tx);
  return {
    ...prismaSubmissionClaims(tx),
    async lock(requestId, campaignId) {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM order_requests WHERE id = ${requestId}::uuid AND campaign_id = ${campaignId}::uuid FOR UPDATE`;
      return locked.length > 0 ? findOne(tx, requestId, campaignId) : null;
    },

    async personExists(personId) {
      return (await tx.person.count({ where: { id: personId } })) > 0;
    },

    async lockPhoneOwner(phone) {
      // People have no unique phone (RN-05 lets the team confirm a duplicate), so a
      // transaction lock on the number serializes confirmations that use it.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`phone:${phone}`}))`;
      const owner = await tx.person.findFirst({ where: { phone }, orderBy: { createdAt: 'asc' }, select: { id: true } });
      return owner?.id ?? null;
    },

    async createPerson(person) {
      return (await tx.person.create({ data: person, select: { id: true } })).id;
    },

    async openOrder(personId, batchId, userId) {
      return (await orders.openOrder(personId, batchId, userId)).orderId;
    },

    addItems: (orderId, items, userId) => orders.addItems(orderId, items, userId),

    async markConfirmed(requestId, userId, orderId) {
      await tx.orderRequest.update({
        where: { id: requestId, status: 'pending' },
        data: { status: 'confirmed', decidedAt: new Date(), decidedBy: userId, orderId },
      });
    },

    async markDeclined(requestId, userId, reason) {
      await tx.orderRequest.update({
        where: { id: requestId, status: 'pending' },
        data: { status: 'declined', decidedAt: new Date(), decidedBy: userId, declineReason: reason },
      });
    },
  };
}

async function findOne(client: PrismaTransaction, requestId: string, campaignId: string): Promise<OrderRequest | null> {
  const row = await client.orderRequest.findFirst({ where: { id: requestId, campaignId }, include: REQUEST_INCLUDE });
  if (!row) return null;
  const [request] = await toRequests(client, [row]);
  return request ?? null;
}

async function toRequests(client: PrismaTransaction, rows: RequestRow[]): Promise<OrderRequest[]> {
  const deciders = [...new Set(rows.flatMap((row) => (row.decidedBy ? [row.decidedBy] : [])))];
  const users = new Map(
    (await client.user.findMany({ where: { id: { in: deciders } }, select: { id: true, name: true } })).map((user) => [user.id, user.name]),
  );
  const ref = (id: string): UserRef => ({ id, name: users.get(id) ?? UNKNOWN_USER });
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    phone: row.phone,
    batch: { id: row.batch.id, number: row.batch.number, endsOn: fromDbDate(row.batch.endsOn) },
    items: row.items.map(({ garmentTypeId, colorId, size, kids, forWhom, amountCents }) => ({
      garmentTypeId,
      colorId,
      size,
      kids,
      forWhom,
      amountCents,
    })),
    createdAt: row.createdAt,
    status: row.status,
    decision:
      row.decidedAt && row.decidedBy
        ? { at: row.decidedAt, by: ref(row.decidedBy), orderId: row.orderId, reason: row.declineReason }
        : null,
  }));
}
