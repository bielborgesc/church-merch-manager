import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../../../shared/time/clock.js';
import { decideRefresh } from '../domain/refresh-token.js';
import { RefreshRaceError, sessionExpired } from './auth-errors.js';
import { SessionRepository } from './ports/session-repository.js';
import { UserRepository } from './ports/user-repository.js';
import { hashRefreshToken, SessionIssuer, type IssuedSession } from './session-issuer.js';

/** Trades a refresh token for a new pair, rotating it (RN-30). */
@Injectable()
export class RefreshSessionUseCase {
  private readonly logger = new Logger(RefreshSessionUseCase.name);

  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly issuer: SessionIssuer,
    private readonly clock: Clock,
  ) {}

  async execute(presentedToken: string | undefined): Promise<IssuedSession> {
    if (!presentedToken) throw sessionExpired();
    const stored = await this.sessions.findByHash(hashRefreshToken(presentedToken));
    if (!stored) throw sessionExpired();

    const now = this.clock.now();
    const decision = decideRefresh(stored, now);
    if (decision === 'reuse') {
      // Only ids: never the token.
      this.logger.warn(`Refresh token reuse detected; family ${stored.familyId} revoked`);
      await this.sessions.revokeFamily(stored.familyId, now);
    }
    if (decision === 'race') throw new RefreshRaceError();
    if (decision !== 'rotate') throw sessionExpired();

    const user = await this.users.findById(stored.userId);
    if (!user?.active) {
      await this.sessions.revokeFamily(stored.familyId, now);
      throw sessionExpired();
    }

    const successor = this.issuer.newRefreshToken(user.id, stored.familyId);
    const rotated = await this.sessions.rotate(stored, successor.record, now);
    // A concurrent request rotated it between our read and our write.
    if (!rotated) throw new RefreshRaceError();
    return this.issuer.issue(user, successor);
  }
}
