import { Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Clock } from '../../../shared/time/clock.js';
import { REFRESH_TOKEN_LIFETIME_MS } from '../domain/refresh-token.js';
import type { User } from '../domain/user.js';
import { AccessTokenService } from './ports/access-token-service.js';
import type { NewRefreshToken } from './ports/session-repository.js';

const REFRESH_TOKEN_BYTES = 32;

/** What login and refresh hand to the controller: the cookie value never reaches the body. */
export interface IssuedSession {
  accessToken: string;
  expiresIn: number;
  user: User;
  refreshToken: { value: string; expiresAt: Date };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Builds the pair of tokens of a session. Storing the refresh token is up to the caller. */
@Injectable()
export class SessionIssuer {
  constructor(
    private readonly accessTokens: AccessTokenService,
    private readonly clock: Clock,
  ) {}

  newRefreshToken(userId: string, familyId: string = randomUUID()): { value: string; record: NewRefreshToken } {
    const value = randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
    const expiresAt = new Date(this.clock.now().getTime() + REFRESH_TOKEN_LIFETIME_MS);
    return { value, record: { familyId, userId, tokenHash: hashRefreshToken(value), expiresAt } };
  }

  async issue(user: User, refresh: { value: string; record: NewRefreshToken }): Promise<IssuedSession> {
    const accessToken = await this.accessTokens.sign({ userId: user.id, sessionVersion: user.sessionVersion });
    return {
      accessToken,
      expiresIn: this.accessTokens.lifetimeSeconds,
      user,
      refreshToken: { value: refresh.value, expiresAt: refresh.record.expiresAt },
    };
  }
}
