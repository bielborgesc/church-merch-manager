import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, hkdfSync } from 'node:crypto';
import type { Environment } from '../../config/environment.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Clock } from '../time/clock.js';
import { RateLimiter, type RateLimitRule } from './rate-limiter.js';

/** Longer than the longest window (one day); older rows are swept on the way. */
const KEEP_FOR = '2 days';
const MS_PER_SECOND = 1000;
const HMAC_KEY_BYTES = 32;
/** Separates this key from every other use of JWT_SECRET (HKDF "info"). */
const KEY_PURPOSE = 'merchly rate-limit key v1';

/**
 * Fixed windows aligned to the clock, one row per bucket, key and window. The key
 * (an IP, a phone, an e-mail) is stored only as an HMAC, so the table holds no
 * personal data in clear and the hash cannot be reversed by trying every phone.
 * The HMAC key is derived from JWT_SECRET with HKDF: knowing one does not give the other.
 */
@Injectable()
export class PrismaRateLimiter extends RateLimiter {
  private readonly hmacKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    config: ConfigService<Environment, true>,
  ) {
    super();
    const secret = config.get('JWT_SECRET', { infer: true });
    this.hmacKey = Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), KEY_PURPOSE, HMAC_KEY_BYTES));
  }

  async tryCount(rule: RateLimitRule, key: string): Promise<boolean> {
    const { keyHash, windowStart } = this.slot(rule, key);
    await this.prisma.$executeRawUnsafe(`DELETE FROM rate_limit_hits WHERE window_start < now() - interval '${KEEP_FOR}'`);
    // One statement: concurrent hits on the same key wait for each other and all count.
    const [row] = await this.prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO rate_limit_hits (bucket, key_hash, window_start, count)
      VALUES (${rule.bucket}, ${keyHash}, ${windowStart}, 1)
      ON CONFLICT (bucket, key_hash, window_start) DO UPDATE SET count = rate_limit_hits.count + 1
      RETURNING count`;
    return (row?.count ?? Number.POSITIVE_INFINITY) <= rule.limit;
  }

  async hits(rule: RateLimitRule, key: string): Promise<number> {
    const { keyHash, windowStart } = this.slot(rule, key);
    const [row] = await this.prisma.$queryRaw<{ count: number }[]>`
      SELECT count FROM rate_limit_hits WHERE bucket = ${rule.bucket} AND key_hash = ${keyHash} AND window_start = ${windowStart}`;
    return row?.count ?? 0;
  }

  async release(rule: RateLimitRule, key: string): Promise<void> {
    const { keyHash, windowStart } = this.slot(rule, key);
    await this.prisma.$executeRaw`
      UPDATE rate_limit_hits SET count = count - 1
      WHERE bucket = ${rule.bucket} AND key_hash = ${keyHash} AND window_start = ${windowStart} AND count > 1`;
  }

  private slot(rule: RateLimitRule, key: string) {
    const windowMs = rule.windowSeconds * MS_PER_SECOND;
    const windowStart = new Date(Math.floor(this.clock.now().getTime() / windowMs) * windowMs);
    const keyHash = createHmac('sha256', this.hmacKey).update(`${rule.bucket}|${key}`).digest('hex');
    return { keyHash, windowStart };
  }
}
