import { Injectable } from '@nestjs/common';
import { clientKey } from '../../../shared/rate-limit/client-key.js';
import { Clock } from '../../../shared/time/clock.js';
import { RateLimiter, type RateLimitRule } from '../../../shared/rate-limit/rate-limiter.js';
import type { User } from '../domain/user.js';
import { invalidCredentials, tooManyAttempts } from './auth-errors.js';
import { PasswordHasher } from './ports/password-hasher.js';
import { SessionRepository } from './ports/session-repository.js';
import { UserRepository, type UserWithPassword } from './ports/user-repository.js';
import { SessionIssuer, type IssuedSession } from './session-issuer.js';

const MINUTE_SECONDS = 60;

/**
 * Contract, section 2. The per-IP limits are counted when an attempt arrives (one
 * atomic step, so parallel requests cannot slip through) and given back when it
 * succeeds: only failures use them up, and they may refuse anyone.
 */
const IP_LIMITS = {
  /** One address trying many e-mails. */
  perIp: { bucket: 'login:ip', limit: 20, windowSeconds: MINUTE_SECONDS },
  /** One address trying one e-mail. */
  perIpAndEmail: { bucket: 'login:ip-email', limit: 5, windowSeconds: MINUTE_SECONDS },
} satisfies Record<string, RateLimitRule>;

/**
 * Wrong passwords for one e-mail from any address (a spread-out guessing attack).
 * This counter never refuses: refusing would let anyone lock the real owner out.
 * Past the threshold, every attempt on the e-mail waits a little longer before the
 * password is checked, right or wrong, so the wait reveals nothing.
 */
const FAILURES_PER_EMAIL = { bucket: 'login:email-failures', limit: 10, windowSeconds: 15 * MINUTE_SECONDS } satisfies RateLimitRule;
const SLOWDOWN_STEP_MS = 500;
const MAX_SLOWDOWN_MS = 5000;

export interface LoginInput {
  email: string;
  password: string;
  clientIp: string;
}

@Injectable()
export class LoginUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly issuer: SessionIssuer,
    private readonly limiter: RateLimiter,
    private readonly clock: Clock,
  ) {}

  async execute({ email, password, clientIp }: LoginInput): Promise<IssuedSession> {
    const ip = clientKey(clientIp);
    const counted: [RateLimitRule, string][] = [
      [IP_LIMITS.perIp, ip],
      [IP_LIMITS.perIpAndEmail, `${ip}|${email}`],
    ];
    for (const [rule, key] of counted) {
      if (!(await this.limiter.tryCount(rule, key))) throw tooManyAttempts();
    }
    await this.slowDownIfGuessed(email);

    const user = await this.verifyOrCountFailure(email, password);
    await Promise.all(counted.map(([rule, key]) => this.limiter.release(rule, key)));
    const refresh = this.issuer.newRefreshToken(user.id);
    await this.sessions.create(refresh.record);
    return this.issuer.issue(withoutPassword(user), refresh);
  }

  private async slowDownIfGuessed(email: string): Promise<void> {
    const failures = await this.limiter.hits(FAILURES_PER_EMAIL, email);
    const excess = failures - FAILURES_PER_EMAIL.limit;
    if (excess <= 0) return;
    await this.clock.pause(Math.min(excess * SLOWDOWN_STEP_MS, MAX_SLOWDOWN_MS));
  }

  private async verifyOrCountFailure(email: string, password: string): Promise<UserWithPassword> {
    try {
      return await this.verify(email, password);
    } catch (error) {
      await this.limiter.tryCount(FAILURES_PER_EMAIL, email);
      throw error;
    }
  }

  private async verify(email: string, password: string): Promise<UserWithPassword> {
    const user = await this.users.findByEmailWithPassword(email);
    if (!user) {
      // Same time as a real check: the answer must not reveal who exists.
      await this.hasher.verifyNothing(password);
      throw invalidCredentials();
    }
    const passwordMatches = await this.hasher.verify(user.passwordHash, password);
    if (!passwordMatches || !user.active) throw invalidCredentials();
    return user;
  }
}

function withoutPassword(user: UserWithPassword): User {
  return { id: user.id, name: user.name, email: user.email, role: user.role, active: user.active, sessionVersion: user.sessionVersion };
}
