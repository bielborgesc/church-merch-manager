import { describe, expect, it } from 'vitest';
import { decideRefresh, REUSE_GRACE_MS, type StoredRefreshToken } from './refresh-token.js';

const now = new Date('2027-05-10T12:00:00Z');
const fresh: StoredRefreshToken = {
  id: 't',
  familyId: 'f',
  userId: 'u',
  expiresAt: new Date('2027-06-01T00:00:00Z'),
  rotatedAt: null,
  revokedAt: null,
};

describe('decideRefresh', () => {
  it('rotates a valid token', () => {
    expect(decideRefresh(fresh, now)).toBe('rotate');
  });

  it('refuses an expired or revoked token', () => {
    expect(decideRefresh({ ...fresh, expiresAt: now }, now)).toBe('expired');
    expect(decideRefresh({ ...fresh, revokedAt: now }, now)).toBe('expired');
  });

  it('treats a second use right after rotation as a race', () => {
    expect(decideRefresh({ ...fresh, rotatedAt: new Date(now.getTime() - REUSE_GRACE_MS) }, now)).toBe('race');
  });

  it('treats a later second use as reuse of a stolen token', () => {
    expect(decideRefresh({ ...fresh, rotatedAt: new Date(now.getTime() - REUSE_GRACE_MS - 1) }, now)).toBe('reuse');
  });
});
