import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AntiBotVerifier } from '../src/modules/self-order/application/ports/anti-bot-verifier.js';
import { CODE_ALPHABET, CODE_LENGTH } from '../src/modules/self-order/domain/request-code.js';
import { PrismaService } from '../src/shared/prisma/prisma.service.js';
import { catalogOf, setUpCampaign, type CampaignView } from './support/campaign.js';
import { item } from './support/orders.js';
import { api, createTestApp, MERCHLY_HEADER, resetDatabase, TestClock } from './support/test-app.js';
import { createTeam, type TeamUsers } from './support/users.js';

const SLUG = 'juventude-exemplo';
const CODE = /^[ACDEFGHJKMNPQRTUVWXY34679]{6}$/;
const TEN_MINUTES_MS = 10 * 60_000;
const FRONTEND_URL = 'http://localhost:5173';

let app: NestExpressApplication;
let team: TeamUsers;
let campaign: CampaignView;
let catalog: ReturnType<typeof catalogOf>;
const clock = new TestClock('2027-04-10');
let ipCounter = 0;

/** A different client address per call, unless the test pins one. */
const nextIp = () => `198.51.100.${(ipCounter++ % 250) + 1}`;

beforeAll(async () => {
  app = await createTestApp(clock);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  clock.set('2027-04-10');
  await resetDatabase(app);
  team = await createTeam(app);
  campaign = await setUpCampaign(app, team.admin.token);
  catalog = catalogOf(campaign);
});

function server() {
  return app.getHttpServer() as Parameters<typeof request>[0];
}

function page(slug = SLUG, ip = nextIp()) {
  return request(server()).get(`/api/public/campaigns/${slug}`).set('X-Forwarded-For', ip);
}

function orderBody(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Bianca Quintela',
    phone: '(00) 99001-7001',
    items: [item(catalog.normal, catalog.sand, 'M'), item(catalog.normal, catalog.ocean, '8', { kids: true, forWhom: 'Theo' })],
    consent: true,
    website: '',
    antiBotToken: null,
    ...overrides,
  };
}

function send(overrides: Record<string, unknown> = {}, ip = nextIp(), slug = SLUG) {
  return request(server()).post(`/api/public/campaigns/${slug}/orders`).set(MERCHLY_HEADER).set('X-Forwarded-For', ip).send(orderBody(overrides));
}

async function pending(token = team.secretary.token) {
  return (await api(app).get('/order-requests', token).expect(200)).body.items as { id: string; code: string; [key: string]: unknown }[];
}

async function saveCampaign(overrides: Record<string, unknown>) {
  await api(app).put('/campaigns/current', { ...campaign, ...overrides }, team.admin.token).expect(200);
}

describe('GET /api/public/campaigns/:slug', () => {
  it('shows only what the public page needs', async () => {
    await saveCampaign({ garmentTypes: [campaign.garmentTypes[0], { ...campaign.garmentTypes[1], active: false }] });

    const response = await page().expect(200);

    expect(response.body).toEqual({
      slug: SLUG,
      name: 'Camisetas 2027',
      branding: { organizationName: 'Juventude Exemplo', logoUrl: null },
      status: 'open',
      batch: {
        id: catalog.batch1,
        number: 1,
        endsOn: '2027-04-30',
        prices: [
          { garmentTypeId: catalog.normal, amountCents: 4500 },
          { garmentTypeId: catalog.dress, amountCents: 7500 },
        ],
      },
      garmentTypes: [campaign.garmentTypes[0]],
      colors: campaign.colors,
      adultSizes: ['P', 'M', 'G'],
      kidsSizes: ['4', '8'],
      maxItems: 20,
      pix: { keyType: 'email', key: 'pix@exemplo.org', holder: 'Tesouraria Exemplo', bank: null },
      whatsAppPhone: '00990001234',
      antiBot: null,
    });
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('shows only the brand when the page is off or no batch is open', async () => {
    clock.set('2027-06-15');
    expect((await page().expect(200)).body).toMatchObject({ status: 'closed', batch: null, pix: null, whatsAppPhone: null, garmentTypes: [] });

    clock.set('2027-04-10');
    await saveCampaign({ selfOrder: { enabled: false, slug: SLUG, whatsAppPhone: null } });
    const off = await page().expect(200);
    expect(off.body).toMatchObject({ status: 'disabled', batch: null, pix: null, colors: [], adultSizes: [] });
    expect(off.body.branding.organizationName).toBe('Juventude Exemplo');
  });

  it('answers 404 for a slug that does not exist, including the old one after a change', async () => {
    await page('nada-aqui').expect(404);
    await saveCampaign({ selfOrder: { enabled: true, slug: 'camisetas-novas', whatsAppPhone: '00990001234' } });

    await page(SLUG).expect(404);
    await page('camisetas-novas').expect(200);
    await send({}, nextIp(), SLUG).expect(404);
  });
});

describe('POST /api/public/campaigns/:slug/orders', () => {
  it('saves an order waiting for confirmation, kept out of every number', async () => {
    const response = await send().expect(201);

    expect(response.body).toEqual({
      code: expect.stringMatching(CODE) as unknown,
      name: 'Bianca Quintela',
      batchNumber: 1,
      items: [
        { ...item(catalog.normal, catalog.sand, 'M'), amountCents: 4500 },
        { ...item(catalog.normal, catalog.ocean, '8', { kids: true, forWhom: 'Theo' }), amountCents: 4500 },
      ],
      totalCents: 9000,
    });
    const [queued] = await pending();
    expect(queued).toMatchObject({ code: response.body.code, name: 'Bianca Quintela', phone: '00990017001', status: 'pending', totalCents: 9000 });
    expect((await api(app).get('/orders', team.admin.token).expect(200)).body).toEqual([]);
    const summary = await api(app).get(`/summary?batchId=${catalog.batch1}`, team.viewer.token).expect(200);
    expect(summary.body.pendingRequests).toEqual({ orders: 1, items: 2, totalCents: 9000 });
    expect(summary.body.money.soldCents).toBe(0);
    expect(summary.body.grid.total).toBe(0);
    const stored = await app.get(PrismaService).orderRequest.findFirstOrThrow();
    expect(stored.consentAt).toBeInstanceOf(Date);
  });

  it('answers the same whether the phone and the name already exist', async () => {
    await api(app).post('/people', { name: 'Bianca Quintela', phone: '00990017001', confirmDuplicate: true }, team.secretary.token).expect(201);

    const known = await send().expect(201);
    const unknown = await send({ name: 'Rita Fontes', phone: '00990017002' }).expect(201);

    const shape = (body: Record<string, unknown>) => ({ ...body, code: 'X', name: 'X' });
    expect(shape(known.body)).toEqual(shape(unknown.body));
    expect(Object.keys(known.headers).sort()).toEqual(Object.keys(unknown.headers).sort());
  });

  it('answers a filled honeypot with a success and saves nothing', async () => {
    const response = await send({ website: 'https://spam.example' }).expect(201);

    expect(response.body.code).toMatch(CODE);
    expect(await pending()).toEqual([]);
  });

  it('validates name, phone, consent and items, up to 20 items', async () => {
    const invalid = await send({ name: 'Bi', phone: '9900', consent: false, items: [] }).expect(400);
    expect(Object.keys(invalid.body.error.fields).sort()).toEqual(['consent', 'items', 'name', 'phone']);

    const many = Array.from({ length: 21 }, () => item(catalog.normal, catalog.sand));
    expect((await send({ items: many }).expect(400)).body.error.fields.items).toBe('Escolha de 1 a 20 peças.');
    await send({ items: many.slice(0, 20) }).expect(201);
    expect((await send({ items: [item(catalog.normal, catalog.sand, 'XG')] }).expect(400)).body.error.fields['items.0']).toBeDefined();
  });

  it('answers 409 SELF_ORDER_CLOSED when the page is off or no batch is open', async () => {
    clock.set('2027-06-15');
    expect((await send().expect(409)).body.error.code).toBe('SELF_ORDER_CLOSED');
    clock.set('2027-04-10');
    await saveCampaign({ selfOrder: { enabled: false, slug: SLUG, whatsAppPhone: null } });
    expect((await send().expect(409)).body.error.code).toBe('SELF_ORDER_CLOSED');
    await send({}, nextIp(), 'nada-aqui').expect(404);
  });

  it('answers a repeated Idempotency-Key with the first receipt, and saves once', async () => {
    const key = '0b6f7c1e-2d3a-4b5c-8d9e-0f1a2b3c4d5e';
    const first = await send({}, nextIp()).set('Idempotency-Key', key).expect(201);
    const again = await send({}, nextIp()).set('Idempotency-Key', key).expect(201);

    expect(again.body).toEqual(first.body);
    expect(await app.get(PrismaService).orderRequest.count()).toBe(1);
    await send({}, nextIp()).set('Idempotency-Key', 'nao-e-uuid').expect(400);
    const reused = await send({ phone: '00990070000' }, nextIp()).set('Idempotency-Key', key).expect(422);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await app.get(PrismaService).orderRequest.count()).toBe(1);
  });

  it('needs no login nor cookie, but needs the X-Requested-With header', async () => {
    await request(server()).post(`/api/public/campaigns/${SLUG}/orders`).send(orderBody()).expect(403);
    await send().expect(201);
  });

  it('allows CORS only from the frontend origin', async () => {
    const preflight = (origin: string) =>
      request(server())
        .options(`/api/public/campaigns/${SLUG}/orders`)
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,x-requested-with,idempotency-key');
    const allowed = await preflight(FRONTEND_URL);
    expect(allowed.headers['access-control-allow-origin']).toBe(FRONTEND_URL);
    expect(allowed.headers['access-control-allow-headers']).toContain('Idempotency-Key');
    // The answer always names the one allowed origin, so the browser blocks any other.
    expect((await preflight('https://outro.example')).headers['access-control-allow-origin']).not.toBe('https://outro.example');
  });

  it('limits an IP to 5 sends in 10 minutes and 20 a day, with a generic message', async () => {
    const ip = '203.0.113.9';
    const phoneFor = (index: number) => `0099002${String(index).padStart(4, '0')}`;
    let sent = 0;
    for (let window = 0; window < 4; window++) {
      for (let index = 0; index < 5; index++) await send({ phone: phoneFor(sent++) }, ip).expect(201);
      const blocked = await send({ phone: phoneFor(sent) }, ip).expect(429);
      expect(blocked.body.error).toEqual({ code: 'TOO_MANY_ATTEMPTS', message: 'Muitos envios seguidos. Tente de novo mais tarde.' });
      clock.advance(TEN_MINUTES_MS);
    }

    await send({ phone: phoneFor(sent) }, ip).expect(429);
    await send({ phone: phoneFor(sent) }, '203.0.113.10').expect(201);
  });

  it('accepts +55 and answers 400 (not 500) for a NUL character', async () => {
    const response = await send({ phone: '+55 00 99900-7777' }).expect(201);
    const stored = await app.get(PrismaService).orderRequest.findFirstOrThrow({ where: { code: response.body.code } });
    expect(stored.phone).toBe('00999007777');

    const nul = await send({ name: 'Ana\u0000 Souza' }, '203.0.113.30').expect(400);
    expect(nul.body.error.fields).toEqual({ name: 'Tem um caractere inválido. Apague e digite de novo.' });
  });

  it('does not let invalid sends use up the limit of the valid ones', async () => {
    const ip = '203.0.113.20';
    for (let index = 0; index < 30; index++) await send({ name: '', items: [] }, ip).expect(400);

    await send({}, ip).expect(201);
  });

  it('limits junk from one IP too, with its own higher limit', async () => {
    const ip = '203.0.113.21';
    for (let index = 0; index < 60; index++) await send({ consent: false }, ip).expect(400);

    await send({}, ip).expect(429);
    await send({}, '203.0.113.22').expect(201);
  });

  it('groups IPv6 clients by /64', async () => {
    for (let index = 0; index < 5; index++) await send({ phone: `009900300${index}0` }, `2001:db8:5:6::${index + 1}`).expect(201);

    await send({ phone: '00990030090' }, '2001:db8:5:6:ffff::9').expect(429);
    await send({ phone: '00990030091' }, '2001:db8:5:7::1').expect(201);
  });

  it('answers 429 TOO_MANY_PENDING over the ceiling of waiting orders, without numbers', async () => {
    // Distinct valid codes: the index written in base 25 with the code alphabet.
    const codeOf = (index: number) =>
      Array.from({ length: CODE_LENGTH }, (_, position) => CODE_ALPHABET[Math.floor(index / 25 ** position) % 25]).join('');
    await app.get(PrismaService).orderRequest.createMany({
      data: Array.from({ length: 300 }, (_, index) => ({
        campaignId: campaign.id,
        batchId: catalog.batch1,
        code: codeOf(index),
        name: 'Pedido Antigo',
        phone: '00990040000',
        consentAt: new Date(),
      })),
    });

    const response = await send().expect(429);

    expect(response.body.error).toEqual({ code: 'TOO_MANY_PENDING', message: 'Não conseguimos receber pedidos agora. Tente de novo mais tarde.' });
  });

  it('limits a phone to 3 sends a day in the campaign, from any IP', async () => {
    for (let index = 0; index < 3; index++) await send().expect(201);

    expect((await send().expect(429)).body.error.code).toBe('TOO_MANY_ATTEMPTS');
    await send({ phone: '00990017009' }).expect(201);
  });
});

describe('anti-bot check', () => {
  let guarded: NestExpressApplication;
  const VALID_TOKEN = 'token-valido';

  class FakeTurnstile extends AntiBotVerifier {
    readonly siteKey = 'site-key-de-teste';
    verify(token: string | null): Promise<boolean> {
      return Promise.resolve(token === VALID_TOKEN);
    }
  }

  beforeAll(async () => {
    guarded = await createTestApp(clock, { antiBot: new FakeTurnstile() });
  });
  afterAll(async () => {
    await guarded.close();
  });

  const post = (antiBotToken: string | null) =>
    request(guarded.getHttpServer())
      .post(`/api/public/campaigns/${SLUG}/orders`)
      .set(MERCHLY_HEADER)
      .set('X-Forwarded-For', nextIp())
      .send(orderBody({ antiBotToken }));

  it('shows the site key and refuses a missing or invalid token', async () => {
    const shown = await request(guarded.getHttpServer())
      .get(`/api/public/campaigns/${SLUG}`)
      .set('X-Forwarded-For', nextIp())
      .expect(200);
    expect(shown.body.antiBot).toEqual({ provider: 'turnstile', siteKey: 'site-key-de-teste' });

    expect((await post(null).expect(400)).body.error.code).toBe('ANTI_BOT_FAILED');
    expect((await post('token-falso').expect(400)).body.error.code).toBe('ANTI_BOT_FAILED');
    await post(VALID_TOKEN).expect(201);
  });
});

describe('the "Para confirmar" queue', () => {
  async function queued(overrides: Record<string, unknown> = {}) {
    const { body } = await send(overrides).expect(201);
    const found = (await pending()).find((row) => row.code === body.code);
    if (!found) throw new Error('request not queued');
    return found;
  }

  const confirm = (id: string, personId: string | null, token = team.secretary.token) =>
    api(app).post(`/order-requests/${id}/confirm`, { personId }, token);

  it('confirms as a new person, keeping the batch and the prices the person saw', async () => {
    const rq = await queued();
    clock.set('2027-05-10');
    await saveCampaign({
      batches: campaign.batches.map((batch) => ({ ...batch, prices: batch.prices.map((price) => ({ ...price, amountCents: price.amountCents + 1000 })) })),
    });

    const response = await confirm(rq.id, null).expect(200);

    expect(response.body.request).toMatchObject({
      status: 'confirmed',
      matches: [],
      decision: { by: { id: team.secretary.id, name: 'Marta Ribeiro' }, orderId: response.body.order.id, reason: null },
    });
    expect(response.body.order).toMatchObject({
      person: { name: 'Bianca Quintela', phone: '00990017001' },
      batch: { id: catalog.batch1, number: 1 },
      totals: { totalCents: 9000 },
      createdBy: { id: team.secretary.id },
    });
    expect(response.body.order.items.map((row: { amountCents: number }) => row.amountCents)).toEqual([4500, 4500]);
    expect(await pending()).toEqual([]);
    const collection = await api(app).get('/orders?sort=collection', team.treasurer.token).expect(200);
    expect(collection.body.map((row: { id: string }) => row.id)).toEqual([response.body.order.id]);
  });

  it('shows possible duplicates and joins the chosen person, into the order they already have in the batch', async () => {
    const personId = (
      await api(app).post('/people', { name: 'Bianca Quintela Souza', phone: '00990017001', confirmDuplicate: true }, team.secretary.token).expect(201)
    ).body.id as string;
    const existing = await api(app).post('/orders', { personId, items: [item(catalog.dress, catalog.sand, 'P')] }, team.secretary.token).expect(201);
    const rq = await queued();
    expect(rq['matches']).toMatchObject([{ id: personId, reason: 'same_phone', orders: [{ id: existing.body.id, batchId: catalog.batch1 }] }]);

    const response = await confirm(rq.id, personId).expect(200);

    expect(response.body.order.id).toBe(existing.body.id);
    expect(response.body.order.items).toHaveLength(3);
    expect(response.body.order.totals.totalCents).toBe(7500 + 9000);
    expect(response.body.finalOrder).toEqual({ id: existing.body.id, totalCents: 7500 + 9000, dueCents: 7500 + 9000 });
  });

  it('repeats the first answer for the same Idempotency-Key, and 409 without one', async () => {
    const rq = await queued();
    const key = '7d1e2f3a-4b5c-4d6e-9f0a-1b2c3d4e5f60';

    const first = await confirm(rq.id, null).set('Idempotency-Key', key).expect(200);
    const again = await confirm(rq.id, null).set('Idempotency-Key', key).expect(200);

    expect(again.body.order.id).toBe(first.body.order.id);
    expect(again.body.order.items).toHaveLength(2);
    const otherPerson = await confirm(rq.id, '00000000-0000-4000-8000-000000000000').set('Idempotency-Key', key).expect(422);
    expect(otherPerson.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect((await confirm(rq.id, null).expect(409)).body.error.code).toBe('ALREADY_DECIDED');
  });

  it('pages the queue oldest first, with the total for the menu', async () => {
    const codes: string[] = [];
    for (let index = 0; index < 5; index++) {
      codes.push((await send({ phone: `0099005000${index}` }).expect(201)).body.code as string);
    }

    const first = await api(app).get('/order-requests?status=pending&limit=2', team.secretary.token).expect(200);
    const second = await api(app).get(`/order-requests?limit=2&cursor=${first.body.nextCursor}`, team.secretary.token).expect(200);
    const last = await api(app).get(`/order-requests?limit=2&cursor=${second.body.nextCursor}`, team.secretary.token).expect(200);

    expect(first.body.total).toBe(5);
    const seen = [first, second, last].flatMap((page) => (page.body.items as { code: string }[]).map((row) => row.code));
    expect(seen).toEqual(codes);
    expect(last.body.nextCursor).toBeNull();
    await api(app).get('/order-requests?limit=500', team.secretary.token).expect(400);
    await api(app).get('/order-requests?cursor=abc', team.secretary.token).expect(400);
  });

  it('answers 409 PHONE_IN_USE when a new person would repeat a phone, pointing to its owner', async () => {
    const personId = (
      await api(app).post('/people', { name: 'Carla Menezes', phone: '00990017001', confirmDuplicate: true }, team.secretary.token).expect(201)
    ).body.id as string;
    const rq = await queued();

    const response = await confirm(rq.id, null).expect(409);

    expect(response.body.error).toMatchObject({ code: 'PHONE_IN_USE', details: { personId } });
    expect(await pending()).toHaveLength(1);
  });

  it('creates one order when two people confirm at the same time', async () => {
    const rq = await queued();

    const answers = await Promise.all([confirm(rq.id, null), confirm(rq.id, null, team.admin.token)]);

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
    expect(answers.find((answer) => answer.status === 409)?.body.error.code).toBe('ALREADY_DECIDED');
    const prisma = app.get(PrismaService);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.item.count()).toBe(2);
    expect(await prisma.person.count()).toBe(1);
  });

  it('declines with an optional reason and keeps it for history only', async () => {
    const rq = await queued();

    const response = await api(app).post(`/order-requests/${rq.id}/decline`, { reason: 'Pedido repetido' }, team.admin.token).expect(200);

    expect(response.body).toMatchObject({ status: 'declined', decision: { by: { id: team.admin.id }, orderId: null, reason: 'Pedido repetido' } });
    expect(await pending()).toEqual([]);
    expect((await api(app).get('/order-requests?status=declined', team.admin.token).expect(200)).body.items).toHaveLength(1);
    expect((await confirm(rq.id, null).expect(409)).body.error.code).toBe('ALREADY_DECIDED');
    const summary = await api(app).get('/summary', team.viewer.token).expect(200);
    expect(summary.body.pendingRequests).toEqual({ orders: 0, items: 0, totalCents: 0 });
  });

  it('answers 404 for a request or a person that does not exist', async () => {
    const rq = await queued();
    await confirm('00000000-0000-4000-8000-000000000000', null).expect(404);
    await confirm(rq.id, '00000000-0000-4000-8000-000000000000').expect(404);
    await api(app).post('/order-requests/nada/decline', {}, team.admin.token).expect(404);
  });

  it('is only for admin and secretary', async () => {
    const rq = await queued();
    for (const role of ['treasurer', 'coordinator', 'viewer'] as const) {
      await api(app).get('/order-requests', team[role].token).expect(403);
      await confirm(rq.id, null, team[role].token).expect(403);
      await api(app).post(`/order-requests/${rq.id}/decline`, {}, team[role].token).expect(403);
    }
    await api(app).get('/order-requests').expect(401);
    await pending(team.admin.token);
  });
});
