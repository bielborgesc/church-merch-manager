/** 30 days, the life of the refresh cookie (contract, section 2). */
export const REFRESH_TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Two tabs opened at once both present the same refresh token. Within this window a
 * second use is taken as such a race: it is refused, but the family survives.
 */
export const REUSE_GRACE_MS = 15_000;

export interface StoredRefreshToken {
  id: string;
  familyId: string;
  userId: string;
  expiresAt: Date;
  rotatedAt: Date | null;
  revokedAt: Date | null;
}

/**
 * rotate: valid, issue the next token of the family.
 * expired: too old or revoked; refuse.
 * race: rotated a moment ago by a concurrent request; refuse, keep the family.
 * reuse: rotated long ago, so someone kept a copy; revoke the whole family.
 */
export type RefreshDecision = 'rotate' | 'expired' | 'race' | 'reuse';

export function decideRefresh(token: StoredRefreshToken, now: Date): RefreshDecision {
  if (token.revokedAt) return 'expired';
  if (token.rotatedAt) {
    return now.getTime() - token.rotatedAt.getTime() <= REUSE_GRACE_MS ? 'race' : 'reuse';
  }
  if (token.expiresAt.getTime() <= now.getTime()) return 'expired';
  return 'rotate';
}
