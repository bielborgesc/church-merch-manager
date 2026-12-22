import { Global, Module } from '@nestjs/common';
import { PrismaRateLimiter } from './prisma-rate-limiter.js';
import { RateLimiter } from './rate-limiter.js';

/** One limiter for the whole API: login and the public page share the table. */
@Global()
@Module({
  providers: [{ provide: RateLimiter, useClass: PrismaRateLimiter }],
  exports: [RateLimiter],
})
export class RateLimitModule {}
