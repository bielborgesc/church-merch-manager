import { Injectable } from '@nestjs/common';
import { Clock } from '../../../shared/time/clock.js';
import { SessionRepository } from './ports/session-repository.js';
import { hashRefreshToken } from './session-issuer.js';

@Injectable()
export class LogoutUseCase {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly clock: Clock,
  ) {}

  /** Always succeeds: logging out without a session is not an error. */
  async execute(presentedToken: string | undefined): Promise<void> {
    if (!presentedToken) return;
    const stored = await this.sessions.findByHash(hashRefreshToken(presentedToken));
    if (stored) await this.sessions.revokeFamily(stored.familyId, this.clock.now());
  }
}
