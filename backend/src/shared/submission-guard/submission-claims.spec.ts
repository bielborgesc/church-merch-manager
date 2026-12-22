import { describe, expect, it } from 'vitest';
import { DUPLICATE_SUBMISSION_WINDOW_SECONDS, fingerprintOf, IDEMPOTENCY_KEY_WINDOW_SECONDS, stableStringify, submissionGuard } from './submission-claims.js';

describe('fingerprintOf', () => {
  it('ignores the order of object keys', () => {
    expect(fingerprintOf('pay', { a: 1, b: [1, { y: 2, x: 1 }] })).toBe(fingerprintOf('pay', { b: [1, { x: 1, y: 2 }], a: 1 }));
  });

  it('changes with any value', () => {
    expect(fingerprintOf('pay', { amountCents: 100 })).not.toBe(fingerprintOf('pay', { amountCents: 101 }));
    expect(fingerprintOf('pay', 'user-1')).not.toBe(fingerprintOf('pay', 'user-2'));
  });

  it('treats missing and undefined keys alike', () => {
    expect(stableStringify({ a: 1, b: undefined })).toBe(stableStringify({ a: 1 }));
  });
});

describe('submissionGuard', () => {
  const KEY = '3f2b8c4e-0d1a-4c55-9e7f-1a2b3c4d5e6f';
  const OTHER_KEY = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

  it('uses the body for a few seconds without a key', () => {
    const guard = submissionGuard(null, 'pay', 'user-1', { amountCents: 100 });
    expect(guard).toEqual({
      fingerprint: fingerprintOf('pay', 'user-1', { amountCents: 100 }),
      windowSeconds: DUPLICATE_SUBMISSION_WINDOW_SECONDS,
      contentHash: null,
    });
  });

  it('identifies the send by the key, for a day, and keeps the content apart', () => {
    const first = submissionGuard(KEY, 'pay', 'user-1', 'order-1', { amountCents: 100 });
    const otherBody = submissionGuard(KEY, 'pay', 'user-1', 'order-1', { amountCents: 999 });
    const otherTarget = submissionGuard(KEY, 'pay', 'user-1', 'order-2', { amountCents: 100 });
    expect(otherBody.fingerprint).toBe(first.fingerprint);
    expect(otherBody.contentHash).not.toBe(first.contentHash);
    expect(otherTarget.contentHash).not.toBe(first.contentHash);
    expect(submissionGuard(KEY, 'pay', 'user-1', 'order-1', { amountCents: 100 })).toEqual(first);
    expect(submissionGuard(OTHER_KEY, 'pay', 'user-1', { amountCents: 100 }).fingerprint).not.toBe(first.fingerprint);
    expect(submissionGuard(KEY, 'pay', 'user-2', { amountCents: 100 }).fingerprint).not.toBe(first.fingerprint);
    expect(first.windowSeconds).toBe(IDEMPOTENCY_KEY_WINDOW_SECONDS);
  });
});
