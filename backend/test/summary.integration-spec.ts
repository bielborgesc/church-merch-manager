import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogOf, setUpCampaign } from './support/campaign.js';
import { createPersonId, item } from './support/orders.js';
import { api, createTestApp, resetDatabase, TestClock } from './support/test-app.js';
import { createTeam, type TeamUsers } from './support/users.js';

let app: NestExpressApplication;
let team: TeamUsers;
let catalog: ReturnType<typeof catalogOf>;
const clock = new TestClock('2027-04-10');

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
  catalog = catalogOf(await setUpCampaign(app, team.admin.token));
});

async function order(name: string, items: ReturnType<typeof item>[], paidCents = 0) {
  const personId = await createPersonId(app, team.secretary.token, name);
  const created = await api(app).post('/orders', { personId, items }, team.secretary.token).expect(201);
  if (paidCents > 0) {
    await api(app)
      .post(`/orders/${created.body.id}/payments`, { amountCents: paidCents, paidOn: '2027-04-10', method: 'pix' }, team.treasurer.token)
      .expect(201);
  }
  return created.body as { id: string; items: { id: string }[] };
}

function remit(amountCents: number, token = team.treasurer.token, paidOn = '2027-04-10') {
  return api(app).post(`/batches/${catalog.batch1}/remittances`, { amountCents, paidOn, note: 'Transferência para o fornecedor' }, token);
}

describe('GET /api/summary', () => {
  it('sums the batch: people, money, items, installments and grid', async () => {
    await order('Ana Beatriz Lima', [item(catalog.normal, catalog.sand, 'M'), item(catalog.normal, catalog.sand, '4', { kids: true })], 9000);
    await order('Bruno Souza', [item(catalog.dress, catalog.ocean, 'P')], 2000);
    const caio = await order('Caio Martins', [item(catalog.normal, catalog.sand, 'G')]);
    await api(app).post(`/orders/${caio.id}/deliveries`, { itemIds: [caio.items[0]!.id], pickedUpBy: 'Caio' }, team.coordinator.token).expect(200);

    const response = await api(app).get(`/summary?batchId=${catalog.batch1}`, team.viewer.token).expect(200);

    expect(response.body).toEqual({
      batchId: catalog.batch1,
      people: { paid: 1, partial: 1, unpaid: 1 },
      money: { soldCents: 21000, paidCents: 11000, dueCents: 10000, creditCents: 0, remittedCents: 0 },
      items: { sold: 4, delivered: 1 },
      installments: [
        { number: 1, dueOn: '2027-05-10', amountCents: 10500, status: 'ready', missingCents: 10500 },
        { number: 2, dueOn: '2027-06-10', amountCents: 10500, status: 'short', missingCents: 10500 },
      ],
      remittances: [],
      grid: {
        rows: [
          { garmentTypeId: catalog.normal, colorId: catalog.sand, kids: false, counts: { M: 1, G: 1 }, total: 2 },
          { garmentTypeId: catalog.normal, colorId: catalog.sand, kids: true, counts: { '4': 1 }, total: 1 },
          { garmentTypeId: catalog.dress, colorId: catalog.ocean, kids: false, counts: { P: 1 }, total: 1 },
        ],
        total: 4,
      },
      pendingRequests: { orders: 0, items: 0, totalCents: 0 },
    });
  });

  it('sums the whole campaign without batchId, with no installments', async () => {
    await order('Ana Beatriz Lima', [item(catalog.normal, catalog.sand)]);
    clock.set('2027-05-05');
    await order('Bruno Souza', [item(catalog.normal, catalog.sand)]);

    const response = await api(app).get('/summary', team.coordinator.token).expect(200);

    expect(response.body).toMatchObject({ batchId: null, money: { soldCents: 9500 }, installments: [] });
  });

  it('uses the fixed installment amount when the campaign sets one', async () => {
    const campaign = (await api(app).get('/campaigns/current', team.admin.token).expect(200)).body;
    campaign.batches[0].installments[0].amountCents = 1000;
    await api(app).put('/campaigns/current', campaign, team.admin.token).expect(200);
    await order('Ana Beatriz Lima', [item(catalog.normal, catalog.sand)]);

    const response = await api(app).get(`/summary?batchId=${catalog.batch1}`, team.viewer.token).expect(200);

    expect(response.body.installments.map((row: { amountCents: number }) => row.amountCents)).toEqual([1000, 3500]);
  });

  it('answers 404 for a batch of nowhere', async () => {
    await api(app).get('/summary?batchId=00000000-0000-4000-8000-000000000000', team.viewer.token).expect(404);
  });
});

describe('remittances', () => {
  it('registers a remittance and marks the installments it covers', async () => {
    await order('Ana Beatriz Lima', [item(catalog.normal, catalog.sand), item(catalog.normal, catalog.ocean)], 9000);

    const response = await remit(4500).expect(201);

    expect(response.body.money.remittedCents).toBe(4500);
    expect(response.body.installments.map((row: { status: string }) => row.status)).toEqual(['remitted', 'ready']);
    expect(response.body.remittances[0]).toMatchObject({
      amountCents: 4500,
      paidOn: '2027-04-10',
      note: 'Transferência para o fornecedor',
      registeredBy: { id: team.treasurer.id, name: 'Jonas Freitas' },
      voided: null,
    });
  });

  it('records a double tap once', async () => {
    const [first, second] = await Promise.all([remit(1000), remit(1000)]);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.remittances).toHaveLength(1);
    expect(second.body.money.remittedCents).toBe(1000);
  });

  it('voids a remittance and keeps it in the history', async () => {
    const registered = await remit(1000).expect(201);
    const id = registered.body.remittances[0].id;

    const voided = await api(app).post(`/remittances/${id}/void`, { reason: 'Valor errado' }, team.admin.token).expect(200);

    expect(voided.body.money.remittedCents).toBe(0);
    expect(voided.body.remittances[0].voided).toMatchObject({ by: { id: team.admin.id }, reason: 'Valor errado' });
    const twice = await api(app).post(`/remittances/${id}/void`, {}, team.admin.token).expect(409);
    expect(twice.body.error.code).toBe('ALREADY_VOIDED');
  });

  it('validates value and date, and answers 404 for unknown batches', async () => {
    expect((await remit(0).expect(400)).body.error.fields.amountCents).toBeDefined();
    expect((await remit(100, team.treasurer.token, '2027-04-11').expect(400)).body.error.fields.paidOn).toBe('A data não pode ser no futuro.');
    await api(app)
      .post('/batches/00000000-0000-4000-8000-000000000000/remittances', { amountCents: 100, paidOn: '2027-04-10' }, team.admin.token)
      .expect(404);
  });

  it('lets admin and treasurer remit, and only the admin void', async () => {
    for (const role of ['secretary', 'coordinator', 'viewer'] as const) {
      await remit(100, team[role].token).expect(403);
    }
    const registered = await remit(100, team.admin.token).expect(201);
    const voidUrl = `/remittances/${registered.body.remittances[0].id}/void`;
    for (const role of ['treasurer', 'secretary', 'coordinator', 'viewer'] as const) {
      await api(app).post(voidUrl, {}, team[role].token).expect(403);
    }
    await api(app).post(voidUrl, {}, team.admin.token).expect(200);
  });
});
