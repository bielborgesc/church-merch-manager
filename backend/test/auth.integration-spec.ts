import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/shared/prisma/prisma.service.js';
import { api, createTestApp, resetDatabase, TestClock } from './support/test-app.js';
import { createUser, TEST_PASSWORD } from './support/users.js';

let app: NestExpressApplication;
let clock: TestClock;

beforeAll(async () => {
  clock = new TestClock('2027-04-10');
  app = await createTestApp(clock);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  clock.set('2027-04-10');
  await resetDatabase(app);
});

function refreshCookieOf(response: { headers: Record<string, unknown> }): string {
  const cookies = response.headers['set-cookie'] as string[] | undefined;
  const cookie = cookies?.find((value) => value.startsWith('merchly_refresh='));
  if (!cookie) throw new Error('no refresh cookie');
  return cookie.split(';')[0]!;
}

function clearsCookie(response: { headers: Record<string, unknown> }): boolean {
  const cookies = (response.headers['set-cookie'] as string[] | undefined) ?? [];
  return cookies.some((value) => value.startsWith('merchly_refresh=;'));
}

function login(email: string, password = TEST_PASSWORD, ip = '10.1.1.1') {
  return api(app).post('/auth/login', { email, password }).set('X-Forwarded-For', ip);
}

function refresh(cookie?: string) {
  const call = api(app).post('/auth/refresh', undefined);
  return cookie ? call.set('Cookie', cookie) : call;
}

describe('POST /api/auth/login', () => {
  it('returns a short access token and sets the refresh cookie', async () => {
    const user = await createUser(app, 'secretary');

    const response = await login(user.email.toUpperCase()).expect(200);

    expect(response.body).toMatchObject({ expiresIn: 900, user: { email: user.email, role: 'secretary' } });
    const cookie = (response.headers['set-cookie'] as unknown as string[]).find((value) => value.startsWith('merchly_refresh='))!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/auth/);
  });

  it('gives the same answer for a wrong password and an unknown e-mail', async () => {
    const user = await createUser(app, 'viewer');

    const wrong = await login(user.email, 'senha-errada-000').expect(401);
    const unknown = await login('ninguem@exemplo.org').expect(401);

    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body).toEqual({ error: { code: 'INVALID_CREDENTIALS', message: 'E-mail ou senha não conferem.' } });
  });

  it('refuses an inactive user', async () => {
    const user = await createUser(app, 'viewer');
    await app.get(PrismaService).user.update({ where: { id: user.id }, data: { active: false } });

    await login(user.email).expect(401);
  });

  it('blocks the sixth attempt in a minute for the same IP and e-mail', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await login('alvo@exemplo.org', 'senha-errada-000', '10.9.9.9').expect(401);
    }
    const blocked = await login('alvo@exemplo.org', 'senha-errada-000', '10.9.9.9').expect(429);
    expect(blocked.body.error.code).toBe('TOO_MANY_ATTEMPTS');
  });

  it('does not count successful logins against the IP', async () => {
    const user = await createUser(app, 'secretary');
    for (let attempt = 0; attempt < 25; attempt++) await login(user.email, TEST_PASSWORD, '10.8.8.8').expect(200);
  });

  it('keeps separate counters for clients behind the proxy (X-Forwarded-For)', async () => {
    for (let index = 0; index < 20; index++) await login(`lixo-${index}@exemplo.org`, 'senha-errada-000', '10.7.7.7').expect(401);
    await login('lixo-final@exemplo.org', 'senha-errada-000', '10.7.7.7').expect(429);

    const user = await createUser(app, 'admin');
    await login(user.email, TEST_PASSWORD, '10.7.7.8').expect(200);
  });

  it('never locks the owner out: after many failures from many IPs the right password still enters', async () => {
    const user = await createUser(app, 'admin');
    for (let attempt = 0; attempt < 25; attempt++) {
      await login(user.email, 'senha-errada-000', `10.6.${attempt}.1`).expect(401);
    }

    await login(user.email, TEST_PASSWORD, '10.6.200.1').expect(200);
  });

  it('slows down every attempt on a guessed e-mail, more with each failure, and survives a restart', async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      await login('alvo@exemplo.org', 'senha-errada-000', `10.5.${attempt}.1`).expect(401);
    }
    expect(clock.pauses).toEqual([]);

    await login('alvo@exemplo.org', 'senha-errada-000', '10.5.50.1').expect(401);
    await login('alvo@exemplo.org', 'senha-errada-000', '10.5.51.1').expect(401);
    await app.close();
    clock = new TestClock('2027-04-10');
    app = await createTestApp(clock);
    const answer = await login('alvo@exemplo.org', 'senha-errada-000', '10.5.52.1').expect(401);

    expect(clock.pauses).toEqual([1000]);
    expect(answer.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('validates the payload with the error envelope', async () => {
    const response = await api(app).post('/auth/login', { email: 'not-an-email' }).expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(response.body.error.fields)).toEqual(expect.arrayContaining(['email', 'password']));
  });

  it('refuses a write without X-Requested-With', async () => {
    await api(app).raw().post('/api/auth/login').send({ email: 'a@exemplo.org', password: 'x' }).expect(403);
  });
});

describe('POST /api/auth/refresh', () => {
  it('rotates the token: the new one works and the old one is refused', async () => {
    const user = await createUser(app, 'admin');
    const first = refreshCookieOf(await login(user.email).expect(200));

    const renewed = await refresh(first).expect(200);
    const second = refreshCookieOf(renewed);

    expect(second).not.toBe(first);
    await api(app).get('/me', renewed.body.accessToken).expect(200);
    await refresh(second).expect(200);
  });

  it('revokes the whole family when an old token is reused after the grace period', async () => {
    const user = await createUser(app, 'admin');
    const first = refreshCookieOf(await login(user.email).expect(200));
    const second = refreshCookieOf(await refresh(first).expect(200));
    // Pretend the first rotation happened long ago: the copy is a stolen token.
    await app.get(PrismaService).refreshToken.updateMany({
      where: { rotatedAt: { not: null } },
      data: { rotatedAt: new Date(Date.now() - 60_000) },
    });

    const reuse = await refresh(first).expect(401);

    expect(reuse.body.error.code).toBe('SESSION_EXPIRED');
    expect(clearsCookie(reuse)).toBe(true);
    await refresh(second).expect(401);
  });

  it('refuses a second use right after rotation but keeps the family (two tabs)', async () => {
    const user = await createUser(app, 'admin');
    const first = refreshCookieOf(await login(user.email).expect(200));
    const second = refreshCookieOf(await refresh(first).expect(200));

    const late = await refresh(first).expect(401);

    expect(clearsCookie(late)).toBe(false);
    await refresh(second).expect(200);
  });

  it('keeps the cookie of the winner when two tabs refresh at the same time', async () => {
    const user = await createUser(app, 'admin');
    const first = refreshCookieOf(await login(user.email).expect(200));

    const answers = await Promise.all([refresh(first), refresh(first)]);

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 401]);
    const loser = answers.find((answer) => answer.status === 401)!;
    expect(loser.headers['set-cookie']).toBeUndefined();
    const winner = answers.find((answer) => answer.status === 200)!;
    await refresh(refreshCookieOf(winner)).expect(200);
  });

  it('clears the cookie of an unknown token', async () => {
    expect(clearsCookie(await refresh('merchly_refresh=nada').expect(401))).toBe(true);
  });

  it('sweeps tokens that outlived the refresh lifetime at the next login', async () => {
    const user = await createUser(app, 'admin');
    const prisma = app.get(PrismaService);
    const old = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    await prisma.refreshToken.updateMany({ data: { expiresAt: old } });

    await login(user.email).expect(200);

    expect(await prisma.refreshToken.count()).toBe(1);
  });

  it('answers 401 SESSION_EXPIRED without a cookie or without the header', async () => {
    const response = await refresh().expect(401);
    expect(response.body.error.code).toBe('SESSION_EXPIRED');
    await api(app).raw().post('/api/auth/refresh').expect(403);
  });
});

describe('POST /api/auth/logout', () => {
  it('revokes the refresh token and always answers 204', async () => {
    const user = await createUser(app, 'admin');
    const cookie = refreshCookieOf(await login(user.email).expect(200));

    await api(app).post('/auth/logout', undefined).set('Cookie', cookie).expect(204);
    await api(app).post('/auth/logout', undefined).expect(204);

    await refresh(cookie).expect(401);
  });
});

describe('GET /api/health', () => {
  it('answers without login', async () => {
    expect((await api(app).get('/health').expect(200)).body).toEqual({ status: 'ok' });
  });
});

describe('GET /api/me', () => {
  it('returns the user of the token', async () => {
    const user = await createUser(app, 'coordinator');
    const response = await api(app).get('/me', user.token).expect(200);
    expect(response.body).toEqual({ id: user.id, name: 'Paulo Mendes', email: user.email, role: 'coordinator' });
  });

  it('answers 401 UNAUTHENTICATED without a token or with a forged one', async () => {
    const response = await api(app).get('/me').expect(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    await api(app).get('/me', 'eyJhbGciOiJIUzI1NiJ9.e30.forged').expect(401);
  });
});

describe('users (section 10)', () => {
  it('lets only the admin create users and refuses a repeated e-mail', async () => {
    const admin = await createUser(app, 'admin');
    const secretary = await createUser(app, 'secretary');
    const body = { name: 'Lia  Campos', email: 'Nova@Exemplo.org', role: 'viewer', password: 'uma-senha-longa' };

    await api(app).post('/users', body, secretary.token).expect(403);
    const created = await api(app).post('/users', body, admin.token).expect(201);
    expect(created.body).toMatchObject({ name: 'Lia Campos', email: 'nova@exemplo.org', role: 'viewer', active: true });

    const repeated = await api(app).post('/users', body, admin.token).expect(409);
    expect(repeated.body.error.code).toBe('EMAIL_IN_USE');
    await api(app).post('/users', { ...body, email: 'outra@exemplo.org', password: 'curta' }, admin.token).expect(400);
    const nul = await api(app).post('/users', { ...body, name: 'Lia\u0000', email: 'nul@exemplo.org' }, admin.token).expect(400);
    expect(nul.body.error.fields).toEqual({ name: 'Tem um caractere inválido. Apague e digite de novo.' });
  });

  it('ends every session of a user whose password changes', async () => {
    const admin = await createUser(app, 'admin');
    const viewer = await createUser(app, 'viewer');
    const cookie = refreshCookieOf(await login(viewer.email).expect(200));

    await api(app).patch(`/users/${viewer.id}`, { password: 'outra-senha-longa' }, admin.token).expect(200);

    await api(app).get('/me', viewer.token).expect(401);
    await refresh(cookie).expect(401);
  });

  it('refuses to remove the last admin', async () => {
    const admin = await createUser(app, 'admin');

    const response = await api(app).patch(`/users/${admin.id}`, { role: 'viewer' }, admin.token).expect(422);

    expect(response.body.error.code).toBe('LAST_ADMIN');
  });

  it('lists users with their active flag', async () => {
    const admin = await createUser(app, 'admin');
    const response = await api(app).get('/users', admin.token).expect(200);
    expect(response.body).toEqual([{ id: admin.id, name: 'Daniel Prado', email: admin.email, role: 'admin', active: true }]);
  });
});
