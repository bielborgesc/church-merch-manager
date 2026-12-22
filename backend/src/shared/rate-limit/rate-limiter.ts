/** A limit such as "5 per 10 minutes": `bucket` names it, so keys never mix. */
export interface RateLimitRule {
  bucket: string;
  limit: number;
  windowSeconds: number;
}

/**
 * Counts events per key in shared storage, so limits hold across restarts and API
 * processes.
 */
export abstract class RateLimiter {
  /** Counts one event; false when the key went over the limit in this window. */
  abstract tryCount(rule: RateLimitRule, key: string): Promise<boolean>;

  /** Events counted for the key in the current window, without counting one more. */
  abstract hits(rule: RateLimitRule, key: string): Promise<number>;

  /** Gives back one event counted in the current window (a login that succeeded). */
  abstract release(rule: RateLimitRule, key: string): Promise<void>;
}
