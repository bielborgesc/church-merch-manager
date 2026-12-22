import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { REFRESH_TOKEN_LIFETIME_MS, type StoredRefreshToken } from '../domain/refresh-token.js';
import { SessionRepository, type NewRefreshToken } from '../application/ports/session-repository.js';

@Injectable()
export class PrismaSessionRepository extends SessionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(token: NewRefreshToken): Promise<void> {
    await this.deleteStale();
    await this.prisma.refreshToken.create({ data: token });
  }

  /**
   * Swept at each login: tokens past their life, and rotated or revoked ones older
   * than the refresh lifetime (by then a reuse would be refused as expired anyway).
   */
  private async deleteStale(): Promise<void> {
    const cutoff = new Date(Date.now() - REFRESH_TOKEN_LIFETIME_MS);
    await this.prisma.refreshToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: cutoff } }, { rotatedAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] },
    });
  }

  findByHash(tokenHash: string): Promise<StoredRefreshToken | null> {
    return this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: { id: true, familyId: true, userId: true, expiresAt: true, rotatedAt: true, revokedAt: true },
    });
  }

  rotate(current: StoredRefreshToken, successor: NewRefreshToken, now: Date): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      // Conditional update: of two concurrent requests, only one sees count = 1.
      const { count } = await tx.refreshToken.updateMany({
        where: { id: current.id, rotatedAt: null, revokedAt: null },
        data: { rotatedAt: now },
      });
      if (count === 0) return false;
      await tx.refreshToken.create({ data: successor });
      return true;
    });
  }

  async revokeFamily(familyId: string, now: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: now } });
  }
}
