import type { StoredRefreshToken } from '../../domain/refresh-token.js';

export interface NewRefreshToken {
  familyId: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export abstract class SessionRepository {
  abstract create(token: NewRefreshToken): Promise<void>;

  abstract findByHash(tokenHash: string): Promise<StoredRefreshToken | null>;

  /**
   * Marks the token as rotated and stores its successor, atomically. False when a
   * concurrent request rotated or revoked it first: nothing is stored then.
   */
  abstract rotate(current: StoredRefreshToken, successor: NewRefreshToken, now: Date): Promise<boolean>;

  abstract revokeFamily(familyId: string, now: Date): Promise<void>;
}
