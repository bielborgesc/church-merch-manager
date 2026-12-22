import { Injectable } from '@nestjs/common';
import { fromDbDate, toDbDate } from '../../../shared/prisma/dates.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { prismaSubmissionClaims } from '../../../shared/submission-guard/prisma-submission-claims.js';
import { RemittanceStore, type RemittancesTransaction } from '../application/ports/remittance-store.js';
import type { Remittance } from '../domain/remittance.js';

const UNKNOWN_USER = 'Usuário removido';

@Injectable()
export class PrismaRemittanceStore extends RemittanceStore {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findAll(campaignId: string, batchId?: string): Promise<Remittance[]> {
    const rows = await this.prisma.remittance.findMany({ where: { batch: { campaignId, ...(batchId ? { id: batchId } : {}) } } });
    const users = new Map((await this.prisma.user.findMany({ select: { id: true, name: true } })).map((user) => [user.id, user.name]));
    const ref = (id: string) => ({ id, name: users.get(id) ?? UNKNOWN_USER });
    return rows.map((row) => ({
      id: row.id,
      batchId: row.batchId,
      amountCents: row.amountCents,
      paidOn: fromDbDate(row.paidOn),
      note: row.note,
      registeredBy: ref(row.registeredBy),
      createdAt: row.createdAt,
      voided: row.voidedAt && row.voidedBy ? { at: row.voidedAt, by: ref(row.voidedBy), reason: row.voidReason } : null,
    }));
  }

  transaction<T>(work: (tx: RemittancesTransaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) =>
      work({
        ...prismaSubmissionClaims(tx),

        // Only a remittance of the active campaign (defense in depth).
        async lock(remittanceId) {
          const [row] = await tx.$queryRaw<{ id: string; batch_id: string; voided: boolean }[]>`
            SELECT r.id, r.batch_id, r.voided_at IS NOT NULL AS voided FROM remittances r
            JOIN batches b ON b.id = r.batch_id
            JOIN campaigns c ON c.id = b.campaign_id AND c.active
            WHERE r.id = ${remittanceId}::uuid
            FOR UPDATE OF r`;
          return row ? { id: row.id, batchId: row.batch_id, voided: row.voided } : null;
        },

        async add(remittance) {
          await tx.remittance.create({ data: { ...remittance, paidOn: toDbDate(remittance.paidOn) } });
        },

        async void(remittanceId, userId, reason) {
          await tx.remittance.update({
            where: { id: remittanceId, voidedAt: null },
            data: { voidedAt: new Date(), voidedBy: userId, voidReason: reason },
          });
        },
      }),
    );
  }
}
