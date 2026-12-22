import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { catalogOf, setUpCampaign } from './support/campaign.js';
import { createPersonId, item } from './support/orders.js';
import { EnsureCampaignUseCase } from '../src/modules/campaign/application/ensure-campaign.use-case.js';
import { PrismaService } from '../src/shared/prisma/prisma.service.js';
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

function placeOrder(personId: string, items = [item(catalog.normal, catalog.sand)], token = team.secretary.token) {
  return api(app).post('/orders', { personId, items }, token);
}

describe('full flow: order, payment, delivery and transfer', () => {
  it('follows an order from creation to delivery', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');

    // Order: 1 adult Normal (R$ 45) + 1 kids Normal for Lucas (R$ 45), batch 1 prices.
    const created = await placeOrder(ana, [
      item(catalog.normal, catalog.sand),
      item(catalog.normal, catalog.ocean, '8', { kids: true, forWhom: '  Lucas ' }),
    ]).expect(201);
    const order = created.body;
    expect(order).toMatchObject({
      person: { id: ana, name: 'Ana Beatriz Lima', phone: null },
      batch: { id: catalog.batch1, number: 1 },
      totals: { totalCents: 9000, paidCents: 0, dueCents: 9000, creditCents: 0, status: 'unpaid' },
      promise: null,
      lastPaymentOn: null,
      cancelled: false,
      note: null,
      payments: [],
      createdBy: { id: team.secretary.id, name: 'Marta Ribeiro' },
    });
    expect(order.items[1]).toMatchObject({ size: '8', kids: true, forWhom: 'Lucas', amountCents: 4500, status: 'active', delivery: null });
    expect(order.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);

    // A second order for the same person and batch adds to the first one (RN-08).
    const added = await placeOrder(ana, [item(catalog.dress, catalog.sand, 'P')]).expect(200);
    expect(added.body.id).toBe(order.id);
    expect(added.body.totals.totalCents).toBe(16500);

    // Promise, then a partial payment by the secretary, then the rest by the treasurer.
    await api(app).put(`/orders/${order.id}/promise`, { dueOn: '2027-04-20', note: 'Paga quando receber' }, team.treasurer.token).expect(200);
    const partial = await api(app)
      .post(`/orders/${order.id}/payments`, { amountCents: 5000, paidOn: '2027-04-10', method: 'pix', note: null }, team.secretary.token)
      .expect(201);
    expect(partial.body.totals).toMatchObject({ paidCents: 5000, dueCents: 11500, status: 'partial' });
    expect(partial.body.promise).toMatchObject({ dueOn: '2027-04-20', note: 'Paga quando receber', overdue: false });
    expect(partial.body.payments[0]).toMatchObject({ amountCents: 5000, method: 'pix', receivedBy: { id: team.secretary.id } });

    const paid = await api(app)
      .post(`/orders/${order.id}/payments`, { amountCents: 11500, paidOn: '2027-04-09', method: 'cash', note: null }, team.treasurer.token)
      .expect(201);
    expect(paid.body.totals).toMatchObject({ paidCents: 16500, dueCents: 0, status: 'paid' });
    expect(paid.body.promise).toBeNull();
    expect(paid.body.lastPaymentOn).toBe('2027-04-10');

    // Delivery of two items by the coordinator; undo one.
    const [first, second] = paid.body.items.map((row: { id: string }) => row.id);
    const delivered = await api(app)
      .post(`/orders/${order.id}/deliveries`, { itemIds: [first, second], pickedUpBy: 'Ana Beatriz Lima' }, team.coordinator.token)
      .expect(200);
    expect(delivered.body.items[0].delivery).toMatchObject({ pickedUpBy: 'Ana Beatriz Lima', deliveredBy: { id: team.coordinator.id } });

    const again = await api(app)
      .post(`/orders/${order.id}/deliveries`, { itemIds: [first], pickedUpBy: 'Outra pessoa' }, team.coordinator.token)
      .expect(409);
    expect(again.body.error).toMatchObject({ code: 'ALREADY_DELIVERED', details: { itemIds: [first] } });

    const undone = await api(app).delete(`/items/${second}/delivery`, team.admin.token).expect(200);
    expect(undone.body.items[1].delivery).toBeNull();
    await api(app).delete(`/items/${second}/delivery`, team.admin.token).expect(409);

    // A delivered item cannot be cancelled; the undelivered one can.
    const blocked = await api(app).post(`/items/${first}/cancel`, { reason: null }, team.secretary.token).expect(409);
    expect(blocked.body.error.code).toBe('ITEM_DELIVERED');
    const cancelled = await api(app).post(`/items/${second}/cancel`, { reason: 'Desistiu' }, team.secretary.token).expect(200);
    expect(cancelled.body.items[1]).toMatchObject({ status: 'cancelled', cancellation: { by: { id: team.secretary.id }, reason: 'Desistiu' } });
    expect(cancelled.body.totals).toMatchObject({ totalCents: 12000, creditCents: 4500 });
    await api(app).post(`/items/${second}/cancel`, {}, team.secretary.token).expect(409);
  });

  it('transfers an item to another person, leaving credit with the payer (RN-13)', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    const bruno = await createPersonId(app, team.secretary.token, 'Bruno Souza');
    const order = (await placeOrder(ana).expect(201)).body;
    await api(app)
      .post(`/orders/${order.id}/payments`, { amountCents: 4500, paidOn: '2027-04-10', method: 'pix', note: null }, team.treasurer.token)
      .expect(201);

    const response = await api(app).post(`/items/${order.items[0].id}/transfer`, { personId: bruno }, team.admin.token).expect(200);

    const { from, to } = response.body;
    expect(from.items[0]).toMatchObject({
      status: 'transferred',
      transfer: { toPerson: { id: bruno, name: 'Bruno Souza' }, toOrderId: to.id, by: { id: team.admin.id } },
    });
    expect(from.totals).toMatchObject({ totalCents: 0, paidCents: 4500, creditCents: 4500, status: 'paid' });
    expect(from.cancelled).toBe(true);
    expect(to).toMatchObject({ person: { id: bruno }, batch: { id: catalog.batch1 }, totals: { totalCents: 4500, status: 'unpaid' } });
    expect(to.items[0]).toMatchObject({ status: 'active', amountCents: 4500, size: 'M' });

    const same = await api(app).post(`/items/${to.items[0].id}/transfer`, { personId: bruno }, team.admin.token).expect(422);
    expect(same.body.error.code).toBe('SAME_PERSON');
    await api(app).post(`/items/${order.items[0].id}/transfer`, { personId: ana }, team.admin.token).expect(409);
  });
});

describe('POST /api/orders', () => {
  it('uses the batch price at the time of the order (RN-09)', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    clock.set('2027-05-02');
    const order = (await placeOrder(ana).expect(201)).body;
    expect(order.batch.id).toBe(catalog.batch2);
    expect(order.items[0].amountCents).toBe(5000);
  });

  it('lets only the admin place an order in a batch out of its period (RN-03)', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    const body = { personId: ana, batchId: catalog.batch2, items: [item(catalog.normal, catalog.sand)] };

    const denied = await api(app).post('/orders', body, team.secretary.token).expect(403);
    expect(denied.body.error.code).toBe('FORBIDDEN');

    const allowed = await api(app).post('/orders', body, team.admin.token).expect(201);
    expect(allowed.body.items[0].amountCents).toBe(5000);

    // Adding items to the out-of-period order is also the admin's call.
    await api(app).post(`/orders/${allowed.body.id}/items`, { items: [item(catalog.normal, catalog.sand)] }, team.secretary.token).expect(403);
    await api(app).post(`/orders/${allowed.body.id}/items`, { items: [item(catalog.normal, catalog.sand)] }, team.admin.token).expect(200);
  });

  it('answers 422 NO_CURRENT_BATCH between batches', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    clock.set('2027-07-01');
    const response = await placeOrder(ana).expect(422);
    expect(response.body.error.code).toBe('NO_CURRENT_BATCH');
  });

  it('validates the items against the catalog', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    await placeOrder(ana, []).expect(400);
    const dressForKids = await placeOrder(ana, [item(catalog.dress, catalog.sand, '4', { kids: true })]).expect(400);
    expect(dressForKids.body.error.fields['items.0']).toBe('Vestido não tem tamanho infantil.');
    await placeOrder(ana, [item(catalog.normal, catalog.sand, 'XXL')]).expect(400);
    await placeOrder(ana, [item(catalog.normal, catalog.sand, 'M', { forWhom: 'x'.repeat(61) })]).expect(400);
  });

  it('does not reach an order of a campaign that is no longer active', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    const order = (await placeOrder(ana).expect(201)).body;
    const prisma = app.get(PrismaService);
    await prisma.campaign.updateMany({ data: { active: false } });
    await app.get(EnsureCampaignUseCase).execute();

    await api(app).get(`/orders/${order.id}`, team.admin.token).expect(404);
    await api(app)
      .post(`/orders/${order.id}/payments`, { amountCents: 100, paidOn: '2027-04-10', method: 'pix', note: null }, team.admin.token)
      .expect(404);
  });

  it('answers 404 for an unknown person', async () => {
    await placeOrder('00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('creates the items once for a double tap, even at the same time', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');

    const [first, second] = await Promise.all([placeOrder(ana), placeOrder(ana)]);

    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.id).toBe(first.body.id);
    const order = await api(app).get(`/orders/${first.body.id}`, team.viewer.token).expect(200);
    expect(order.body.items).toHaveLength(1);
  });

  it('keeps one order per person and batch when two different submissions race (RN-08)', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');

    const [first, second] = await Promise.all([
      placeOrder(ana, [item(catalog.normal, catalog.sand)]),
      placeOrder(ana, [item(catalog.normal, catalog.ocean)], team.admin.token),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(second.body.id).toBe(first.body.id);
    const order = await api(app).get(`/orders/${first.body.id}`, team.viewer.token).expect(200);
    expect(order.body.items).toHaveLength(2);
  });
});

describe('payments', () => {
  let orderId: string;

  beforeEach(async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    orderId = (await placeOrder(ana).expect(201)).body.id;
  });

  function pay(amountCents: number, token = team.treasurer.token, paidOn = '2027-04-10') {
    return api(app).post(`/orders/${orderId}/payments`, { amountCents, paidOn, method: 'pix', note: null }, token);
  }

  it('records the payment once for a double tap, even at the same time', async () => {
    const [first, second] = await Promise.all([pay(4500), pay(4500)]);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.payments).toHaveLength(1);
    expect(second.body.totals.paidCents).toBe(4500);
  });

  it('with Idempotency-Key, records equal payments with different keys and repeats the same key', async () => {
    const keyA = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
    const keyB = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';

    await pay(1000).set('Idempotency-Key', keyA).expect(201);
    await pay(1000).set('Idempotency-Key', keyB).expect(201);
    const repeated = await pay(1000).set('Idempotency-Key', keyA).expect(201);

    expect(repeated.body.payments).toHaveLength(2);
    expect(repeated.body.totals.paidCents).toBe(2000);
  });

  it('answers 422 IDEMPOTENCY_KEY_REUSED for a key sent again with another amount or order', async () => {
    const key = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';
    const other = await createPersonId(app, team.secretary.token, 'Bruno Teixeira');
    const otherOrderId = (await placeOrder(other).expect(201)).body.id as string;

    await pay(1000).set('Idempotency-Key', key).expect(201);
    const otherAmount = await pay(2500).set('Idempotency-Key', key).expect(422);
    const otherOrder = await api(app)
      .post(`/orders/${otherOrderId}/payments`, { amountCents: 1000, paidOn: '2027-04-10', method: 'pix', note: null }, team.treasurer.token)
      .set('Idempotency-Key', key)
      .expect(422);

    expect(otherAmount.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(otherOrder.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect((await pay(1000).set('Idempotency-Key', key).expect(201)).body.totals.paidCents).toBe(1000);
    expect((await api(app).get(`/orders/${otherOrderId}`, team.treasurer.token).expect(200)).body.totals.paidCents).toBe(0);
  });

  it('accepts more than due as credit (RN-19)', async () => {
    const response = await pay(5000).expect(201);
    expect(response.body.totals).toMatchObject({ creditCents: 500, status: 'paid' });
  });

  it('accepts a refund up to what was paid (RN-16)', async () => {
    await pay(4500).expect(201);
    const tooMuch = await pay(-4501).expect(422);
    expect(tooMuch.body.error.code).toBe('REFUND_EXCEEDS_PAID');
    const refund = await pay(-4500).expect(201);
    expect(refund.body.totals).toMatchObject({ paidCents: 0, status: 'unpaid' });
  });

  it('refuses zero, a future date and a malformed value', async () => {
    expect((await pay(0).expect(400)).body.error.fields.amountCents).toBe('Digite um valor.');
    expect((await pay(100, team.treasurer.token, '2027-04-11').expect(400)).body.error.fields.paidOn).toBe('A data não pode ser no futuro.');
    await api(app).post(`/orders/${orderId}/payments`, { amountCents: 10.5, paidOn: '2027-04-10', method: 'pix' }, team.admin.token).expect(400);
    await api(app).post(`/orders/${orderId}/payments`, { amountCents: 100, paidOn: '2027-04-10', method: 'bitcoin' }, team.admin.token).expect(400);
  });

  it('answers 400 for a NUL character in the note', async () => {
    const response = await api(app)
      .post(`/orders/${orderId}/payments`, { amountCents: 100, paidOn: '2027-04-10', method: 'pix', note: 'troco\u0000' }, team.admin.token)
      .expect(400);
    expect(response.body.error.fields).toEqual({ note: 'Tem um caractere inválido. Apague e digite de novo.' });
  });

  it('voids a payment (admin and treasurer only) and keeps it in the history', async () => {
    const paid = await pay(4500).expect(201);
    const paymentId = paid.body.payments[0].id;

    await api(app).post(`/payments/${paymentId}/void`, { reason: null }, team.secretary.token).expect(403);
    const voided = await api(app).post(`/payments/${paymentId}/void`, { reason: 'Lançado em dobro' }, team.treasurer.token).expect(200);

    expect(voided.body.totals).toMatchObject({ paidCents: 0, status: 'unpaid' });
    expect(voided.body.payments[0].voided).toMatchObject({ by: { id: team.treasurer.id }, reason: 'Lançado em dobro' });
    const twice = await api(app).post(`/payments/${paymentId}/void`, {}, team.admin.token).expect(409);
    expect(twice.body.error.code).toBe('ALREADY_VOIDED');
  });

  it('refuses to void a payment when a refund depends on it', async () => {
    const paid = await pay(4500).expect(201);
    await pay(-4500).expect(201);
    const response = await api(app).post(`/payments/${paid.body.payments[0].id}/void`, {}, team.admin.token).expect(422);
    expect(response.body.error.code).toBe('REFUND_EXCEEDS_PAID');
  });

  it('answers 404 for unknown orders and payments', async () => {
    await api(app).post('/orders/00000000-0000-4000-8000-000000000000/payments', { amountCents: 1, paidOn: '2027-04-10', method: 'pix' }, team.admin.token).expect(404);
    await api(app).post('/payments/00000000-0000-4000-8000-000000000000/void', {}, team.admin.token).expect(404);
  });
});

describe('promises', () => {
  it('refuses a past date and an order already paid', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    const order = (await placeOrder(ana).expect(201)).body;

    await api(app).put(`/orders/${order.id}/promise`, { dueOn: '2027-04-09' }, team.secretary.token).expect(400);
    const set = await api(app).put(`/orders/${order.id}/promise`, { dueOn: '2027-04-12', note: null }, team.secretary.token).expect(200);
    expect(set.body.promise).toMatchObject({ dueOn: '2027-04-12', overdue: false, createdBy: { id: team.secretary.id } });

    clock.set('2027-04-13');
    const overdue = await api(app).get(`/orders/${order.id}`, team.viewer.token).expect(200);
    expect(overdue.body.promise.overdue).toBe(true);

    const cleared = await api(app).delete(`/orders/${order.id}/promise`, team.treasurer.token).expect(200);
    expect(cleared.body.promise).toBeNull();

    await api(app).post(`/orders/${order.id}/payments`, { amountCents: 4500, paidOn: '2027-04-13', method: 'pix' }, team.admin.token).expect(201);
    const paid = await api(app).put(`/orders/${order.id}/promise`, { dueOn: '2027-04-20' }, team.secretary.token).expect(422);
    expect(paid.body.error.code).toBe('ORDER_ALREADY_PAID');
  });
});

describe('GET /api/orders', () => {
  it('filters and sorts as the collection screen needs (RN-22)', async () => {
    const people = {
      ana: await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima'),
      bruno: await createPersonId(app, team.secretary.token, 'Bruno Souza'),
      caio: await createPersonId(app, team.secretary.token, 'Caio Martins'),
      davi: await createPersonId(app, team.secretary.token, 'Davi Rocha'),
    };
    const orders: Record<string, string> = {};
    for (const [key, id] of Object.entries(people)) orders[key] = (await placeOrder(id).expect(201)).body.id;
    await placeOrder(people.bruno, [item(catalog.dress, catalog.sand, 'P', { forWhom: 'Lúcia' })]).expect(200);
    await api(app).post(`/orders/${orders['caio']}/payments`, { amountCents: 4500, paidOn: '2027-04-10', method: 'pix' }, team.admin.token).expect(201);
    await api(app).post(`/orders/${orders['ana']}/payments`, { amountCents: 1000, paidOn: '2027-04-10', method: 'pix' }, team.admin.token).expect(201);
    await api(app).put(`/orders/${orders['davi']}/promise`, { dueOn: '2027-04-10' }, team.admin.token).expect(200);
    clock.set('2027-04-11');

    const names = (body: { person: { name: string } }[]) => body.map((order) => order.person.name);

    const byName = await api(app).get('/orders', team.viewer.token).expect(200);
    expect(names(byName.body)).toEqual(['Ana Beatriz Lima', 'Bruno Souza', 'Caio Martins', 'Davi Rocha']);

    const collection = await api(app).get('/orders?status=owing&sort=collection', team.treasurer.token).expect(200);
    expect(names(collection.body)).toEqual(['Davi Rocha', 'Bruno Souza', 'Ana Beatriz Lima']);

    const search = await api(app).get('/orders?search=lucia', team.coordinator.token).expect(200);
    expect(names(search.body)).toEqual(['Bruno Souza']);

    const promises = await api(app).get('/orders?hasPromise=true', team.viewer.token).expect(200);
    expect(names(promises.body)).toEqual(['Davi Rocha']);

    await api(app).post(`/orders/${orders['ana']}/deliveries`, { itemIds: byName.body[0].items.map((row: { id: string }) => row.id), pickedUpBy: 'Ana' }, team.coordinator.token).expect(200);
    const pending = await api(app).get('/orders?pendingDelivery=true', team.coordinator.token).expect(200);
    expect(names(pending.body)).not.toContain('Ana Beatriz Lima');

    await api(app).get('/orders?status=bad', team.viewer.token).expect(400);
  });

  it('hides cancelled orders unless asked', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    const order = (await placeOrder(ana).expect(201)).body;
    await api(app).post(`/items/${order.items[0].id}/cancel`, {}, team.secretary.token).expect(200);

    await api(app).get('/orders', team.viewer.token).expect(200, []);
    const all = await api(app).get('/orders?includeCancelled=true', team.viewer.token).expect(200);
    expect(all.body[0]).toMatchObject({ id: order.id, cancelled: true });
  });

  it('filters by batch', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    await placeOrder(ana).expect(201);
    await api(app).get(`/orders?batchId=${catalog.batch2}`, team.viewer.token).expect(200, []);
    const batch1 = await api(app).get(`/orders?batchId=${catalog.batch1}`, team.viewer.token).expect(200);
    expect(batch1.body).toHaveLength(1);
  });
});

describe('permissions by role (RN-31)', () => {
  it('refuses with 403 every write outside the matrix', async () => {
    const ana = await createPersonId(app, team.secretary.token, 'Ana Beatriz Lima');
    const bruno = await createPersonId(app, team.secretary.token, 'Bruno Souza');
    const order = (await placeOrder(ana).expect(201)).body;
    const itemId = order.items[0].id;
    const paid = await api(app).post(`/orders/${order.id}/payments`, { amountCents: 100, paidOn: '2027-04-10', method: 'pix' }, team.admin.token).expect(201);
    const paymentId = paid.body.payments[0].id;

    const attempts: [string, (token: string) => ReturnType<ReturnType<typeof api>['get']>][] = [
      ['orders:create', (token) => api(app).post('/orders', { personId: ana, items: [item(catalog.normal, catalog.sand)] }, token)],
      ['items:change', (token) => api(app).post(`/items/${itemId}/cancel`, {}, token)],
      ['items:change', (token) => api(app).post(`/items/${itemId}/transfer`, { personId: bruno }, token)],
      ['payments:register', (token) => api(app).post(`/orders/${order.id}/payments`, { amountCents: 1, paidOn: '2027-04-10', method: 'pix' }, token)],
      ['payments:void', (token) => api(app).post(`/payments/${paymentId}/void`, {}, token)],
      ['promises:change', (token) => api(app).put(`/orders/${order.id}/promise`, { dueOn: '2027-04-20' }, token)],
      ['deliveries:register', (token) => api(app).post(`/orders/${order.id}/deliveries`, { itemIds: [itemId], pickedUpBy: 'Ana' }, token)],
      ['deliveries:register', (token) => api(app).delete(`/items/${itemId}/delivery`, token)],
    ];
    const denied: Record<string, (keyof TeamUsers)[]> = {
      'orders:create': ['treasurer', 'coordinator', 'viewer'],
      'items:change': ['treasurer', 'coordinator', 'viewer'],
      'payments:register': ['coordinator', 'viewer'],
      'payments:void': ['secretary', 'coordinator', 'viewer'],
      'promises:change': ['coordinator', 'viewer'],
      'deliveries:register': ['secretary', 'treasurer', 'viewer'],
    };

    for (const [permission, call] of attempts) {
      for (const role of denied[permission]!) {
        const response = await call(team[role].token);
        expect(response.status, `${role} ${permission}`).toBe(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
      }
    }
  });

  it('lets every role read orders', async () => {
    for (const role of Object.keys(team) as (keyof TeamUsers)[]) {
      await api(app).get('/orders', team[role].token).expect(200);
    }
  });
});
