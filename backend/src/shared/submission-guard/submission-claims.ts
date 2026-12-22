import { createHash } from 'node:crypto';

/**
 * A double tap, a flaky network retry or two tabs may send the same write twice
 * within a few seconds. The first one runs; the copies get the first one's answer.
 */
export const DUPLICATE_SUBMISSION_WINDOW_SECONDS = 10;

/**
 * With an Idempotency-Key the client says which sends are the same intention, so
 * the answer is kept for longer: a retry hours later still gets it.
 */
export const IDEMPOTENCY_KEY_WINDOW_SECONDS = 24 * 60 * 60;

/** What identifies a submission and how long a copy of it is recognized. */
export interface SubmissionGuard {
  fingerprint: string;
  windowSeconds: number;
  /** With a key: what was sent with it. A copy must carry the same content. */
  contentHash: string | null;
}

/** What the first submission produced, so a copy can answer the same. */
export interface SubmissionOutcome {
  resourceId: string;
  status: number;
}

/** Runs inside the same transaction as the write it protects. */
export interface SubmissionClaims {
  /**
   * Claims the fingerprint. Null means "first time, go ahead"; an outcome means the
   * same submission already ran within the window. A concurrent copy waits for the
   * first transaction to finish before getting its answer.
   */
  claim(guard: SubmissionGuard): Promise<SubmissionOutcome | null>;

  /** Records the outcome of a claimed submission, before the transaction commits. */
  complete(guard: SubmissionGuard, outcome: SubmissionOutcome): Promise<void>;
}

/**
 * With a key, the operation, the author and the key identify the send: the same key
 * repeats the answer and a different key is always a new send, even with the same
 * body. The content (target and body, the `details`) is kept with the key, so the
 * same key with other content is refused. Without a key, the same body within a few
 * seconds counts as a copy.
 */
export function submissionGuard(
  idempotencyKey: string | null,
  operation: string,
  authorId: string,
  ...details: unknown[]
): SubmissionGuard {
  if (idempotencyKey) {
    return {
      fingerprint: fingerprintOf(operation, authorId, 'idempotency-key', idempotencyKey),
      windowSeconds: IDEMPOTENCY_KEY_WINDOW_SECONDS,
      contentHash: fingerprintOf(...details),
    };
  }
  return { fingerprint: fingerprintOf(operation, authorId, ...details), windowSeconds: DUPLICATE_SUBMISSION_WINDOW_SECONDS, contentHash: null };
}

/** Same operation, same user, same target and same body give the same fingerprint. */
export function fingerprintOf(...parts: unknown[]): string {
  return createHash('sha256').update(stableStringify(parts)).digest('hex');
}

/** JSON with object keys sorted, so key order never changes the fingerprint. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
