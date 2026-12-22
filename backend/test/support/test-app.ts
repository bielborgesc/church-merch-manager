import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AntiBotVerifier } from '../../src/modules/self-order/application/ports/anti-bot-verifier.js';
import type { IsoDate } from '../../src/shared/domain/calendar.js';
import { PrismaService } from '../../src/shared/prisma/prisma.service.js';
import { Clock } from '../../src/shared/time/clock.js';

/** A day chosen by the test. Moments follow the real clock, shifted when a test needs it. */
export class TestClock extends Clock {
  private shiftMs = 0;

  constructor(private day: IsoDate) {
    super();
  }

  today(): IsoDate {
    return this.day;
  }

  now(): Date {
    return new Date(Date.now() + this.shiftMs);
  }

  set(day: IsoDate): void {
    this.day = day;
    this.shiftMs = 0;
    this.pauses.length = 0;
  }

  /** Pauses asked for, in ms. Tests do not wait: the pause is only recorded. */
  readonly pauses: number[] = [];

  pause(ms: number): Promise<void> {
    this.pauses.push(ms);
    return Promise.resolve();
  }

  /** Moves now() forward, for limits counted in time windows. */
  advance(ms: number): void {
    this.shiftMs += ms;
  }
}

export interface TestOverrides {
  /** Replaces the Turnstile check, which would call Cloudflare. */
  antiBot?: AntiBotVerifier;
}

/** Boots the real application with the same global setup as main.ts. */
export async function createTestApp(clock: TestClock, overrides: TestOverrides = {}): Promise<NestExpressApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Clock)
    .useValue(clock);
  if (overrides.antiBot) builder = builder.overrideProvider(AntiBotVerifier).useValue(overrides.antiBot);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false, bodyParser: false });
  configureApp(app);
  await app.init();
  return app;
}

/** Empties every table, keeping the schema. */
export async function resetDatabase(app: NestExpressApplication): Promise<void> {
  const prisma = app.get(PrismaService);
  await prisma.$executeRawUnsafe(`
    TRUNCATE rate_limit_hits, order_request_items, order_requests, submission_guards, remittances, payments, payment_promises, items, orders, people,
      installments, batch_prices, batches, colors, garment_types, campaigns, refresh_tokens, users CASCADE`);
}

/** Every write needs the anti-CSRF header the frontend always sends. */
export const MERCHLY_HEADER = { 'X-Requested-With': 'merchly' } as const;

export function api(app: NestExpressApplication) {
  const server = app.getHttpServer() as Parameters<typeof request>[0];
  return {
    get: (path: string, token?: string) => withAuth(request(server).get(`/api${path}`), token),
    post: (path: string, body: object | undefined, token?: string) =>
      withAuth(request(server).post(`/api${path}`).set(MERCHLY_HEADER).send(body), token),
    put: (path: string, body: object | undefined, token?: string) =>
      withAuth(request(server).put(`/api${path}`).set(MERCHLY_HEADER).send(body), token),
    patch: (path: string, body: object | undefined, token?: string) =>
      withAuth(request(server).patch(`/api${path}`).set(MERCHLY_HEADER).send(body), token),
    delete: (path: string, token?: string) => withAuth(request(server).delete(`/api${path}`).set(MERCHLY_HEADER), token),
    raw: () => request(server),
  };
}

function withAuth(test: request.Test, token: string | undefined): request.Test {
  return token ? test.set('Authorization', `Bearer ${token}`) : test;
}
