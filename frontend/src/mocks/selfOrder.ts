// Mocked public order page and "Para confirmar" queue, following
// docs/contrato-api.md sections 10 and 11. Delete with the rest of src/mocks.

import { http, HttpResponse } from 'msw';
import type { OrderRequest, PricedItem, PublicCampaign, SelfOrderInput, SelfOrderReceipt } from '../api/types';
import { isValidPhone, phoneDigits } from '../lib/phone';
import { idempotent } from './idempotency';
import { db, newId, type OrderRequestRow } from './db';
import { currentBatchId, fail, findOrCreateOrder, guard, latency, scenario, similarPeople, toDetail, validateItems } from './handlers';

const API = '/api';
const MAX_ITEMS = 20;
// Letters and digits that cannot be confused when read aloud or typed (no 0/O, 1/I/L, 2/Z, 5/S).
const CODE_ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679';
const PHONE_LIMIT = 3;
// Global cap on orders waiting for the team, so a flood cannot bury the queue.
const PENDING_LIMIT = 200;
const MAX_PAGE_SIZE = 100;
const sentByPhone = new Map<string, number>();

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const code = Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
  return db.requests.some((row) => row.code === code) ? newCode() : code;
}

function publicCampaign(): PublicCampaign {
  const campaign = db.campaign;
  const batch = campaign.batches.find((row) => row.id === currentBatchId());
  const enabled = campaign.selfOrder.enabled && scenario() !== 'desligado';
  const status = !enabled ? 'disabled' : batch ? 'open' : 'closed';
  const open = status === 'open' && batch;
  return {
    slug: campaign.selfOrder.slug,
    name: campaign.name,
    branding: { organizationName: campaign.branding.organizationName, logoUrl: campaign.branding.logoUrl },
    status,
    batch: open ? { id: batch.id, number: batch.number, endsOn: batch.endsOn, prices: batch.prices } : null,
    garmentTypes: open ? campaign.garmentTypes.filter((type) => type.active) : [],
    colors: open ? campaign.colors.filter((color) => color.active) : [],
    adultSizes: open ? campaign.adultSizes : [],
    kidsSizes: open ? campaign.kidsSizes : [],
    maxItems: MAX_ITEMS,
    pix: open ? campaign.pix : null,
    whatsAppPhone: open ? campaign.selfOrder.whatsAppPhone : null,
    antiBot: null,
  };
}

function withMatches(row: OrderRequestRow): OrderRequest {
  return { ...row, matches: row.status === 'pending' ? similarPeople(row.name, row.phone) : [] };
}

function validationError(fields: Record<string, string>) {
  return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields });
}

/** ?cenario=cheio: enough pending requests for more than one page of the queue. */
function fillQueue() {
  const pending = db.requests.filter((row) => row.status === 'pending');
  const template = pending[0];
  if (!template || pending.length >= 57) return;
  for (let index = pending.length; index < 57; index += 1) {
    db.requests.push({
      ...template,
      id: `rq-fill-${index}`,
      code: newCode(),
      name: `Pessoa Exemplo ${index + 1}`,
      phone: `0099002${String(index).padStart(4, '0')}`,
      createdAt: new Date(Date.now() - (57 - index) * 60_000).toISOString(),
    });
  }
}

export const selfOrderHandlers = [
  http.get(`${API}/public/campaigns/:slug`, async ({ params }) => {
    await latency();
    if (params.slug !== db.campaign.selfOrder.slug) return fail(404, 'NOT_FOUND', 'Link não encontrado.');
    return HttpResponse.json(publicCampaign());
  }),

  http.post(`${API}/public/campaigns/:slug/orders`, idempotent(async ({ request, params }) => {
    await latency();
    if (params.slug !== db.campaign.selfOrder.slug) return fail(404, 'NOT_FOUND', 'Link não encontrado.');
    const campaign = publicCampaign();
    if (campaign.status !== 'open' || !campaign.batch) {
      return fail(409, 'SELF_ORDER_CLOSED', 'Os pedidos pelo link não estão abertos agora.');
    }
    const body = (await request.json()) as SelfOrderInput;
    const name = body.name?.trim().replace(/\s+/g, ' ') ?? '';
    const phone = phoneDigits(body.phone ?? '');
    const fields: Record<string, string> = {};
    if (name.length < 3 || name.length > 80) fields.name = 'Escreva seu nome completo.';
    if (!isValidPhone(phone)) fields.phone = 'Precisa ter DDD e 10 ou 11 números.';
    if (body.consent !== true) fields.consent = 'Marque para enviar o pedido.';
    const itemsError = (body.items?.length ?? 0) > MAX_ITEMS ? `Até ${MAX_ITEMS} peças por pedido.` : validateItems(body.items);
    if (itemsError) fields.items = itemsError;
    if (Object.keys(fields).length > 0) return validationError(fields);

    const prices = campaign.batch.prices;
    const items: PricedItem[] = body.items.map((item) => ({
      ...item,
      forWhom: item.forWhom?.trim() || null,
      amountCents: prices.find((price) => price.garmentTypeId === item.garmentTypeId)?.amountCents ?? 0,
    }));
    const receipt: SelfOrderReceipt = {
      code: newCode(),
      name,
      batchNumber: campaign.batch.number,
      items,
      totalCents: items.reduce((sum, item) => sum + item.amountCents, 0),
    };

    // RN-38: a filled honeypot gets the same answer, but nothing is saved.
    if (body.website) return HttpResponse.json(receipt, { status: 201 });

    const pendingCount = db.requests.filter((row) => row.status === 'pending').length;
    if (scenario() === 'cheio' || pendingCount >= PENDING_LIMIT) {
      return fail(429, 'TOO_MANY_PENDING', 'Não conseguimos receber pedidos agora. Tente de novo mais tarde.');
    }
    const sent = sentByPhone.get(phone) ?? 0;
    if (sent >= PHONE_LIMIT) return fail(429, 'TOO_MANY_ATTEMPTS', 'Muitos pedidos seguidos deste número. Tente de novo amanhã.');
    sentByPhone.set(phone, sent + 1);

    db.requests.push({
      id: newId('rq'),
      code: receipt.code,
      name,
      phone,
      batch: { id: campaign.batch.id, number: campaign.batch.number, endsOn: campaign.batch.endsOn },
      items,
      totalCents: receipt.totalCents,
      createdAt: new Date().toISOString(),
      status: 'pending',
      decision: null,
    });
    return HttpResponse.json(receipt, { status: 201 });
  })),

  http.get(`${API}/order-requests`, async ({ request }) => {
    const { denied } = guard(request, 'requests:review');
    if (denied) return denied;
    await latency();
    if (scenario() === 'vazio') return HttpResponse.json({ items: [], nextCursor: null, total: 0 });
    if (scenario() === 'cheio') fillQueue();
    const params = new URL(request.url).searchParams;
    const status = params.get('status') ?? 'pending';
    const limit = Math.min(Math.max(Number(params.get('limit')) || 50, 1), MAX_PAGE_SIZE);
    // The cursor is opaque to the screen; here it is just the position of the next row.
    const start = Number(params.get('cursor') ?? 0) || 0;
    const rows = db.requests.filter((row) => row.status === status).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const page = rows.slice(start, start + limit);
    const nextCursor = start + limit < rows.length ? String(start + limit) : null;
    return HttpResponse.json({ items: page.map(withMatches), nextCursor, total: rows.length });
  }),

  http.post(`${API}/order-requests/:id/confirm`, idempotent(async ({ request, params }) => {
    const { user, denied } = guard(request, 'requests:review');
    if (denied) return denied;
    await latency();
    const row = db.requests.find((candidate) => candidate.id === params.id);
    if (!row) return fail(404, 'NOT_FOUND', 'Pedido não encontrado.');
    if (row.status !== 'pending') return fail(409, 'ALREADY_DECIDED', 'Alguém já confirmou ou recusou este pedido.');
    const body = (await request.json()) as { personId: string | null };

    let personId = body.personId;
    if (personId && !db.people.some((person) => person.id === personId)) return fail(404, 'NOT_FOUND', 'Pessoa não encontrada.');
    if (!personId) {
      const owner = db.people.find((person) => person.phone === row.phone);
      if (owner) {
        return fail(409, 'PHONE_IN_USE', `Esse telefone já é de ${owner.name}. Junte ao cadastro dela.`, { details: { personId: owner.id } });
      }
      personId = newId('p');
      db.people.push({ id: personId, name: row.name, phone: row.phone });
    }

    // RN-08: someone who already has an order in the batch gets the items added to it.
    const { order } = findOrCreateOrder(personId, row.batch.id, user);
    for (const item of row.items) {
      db.items.push({
        ...item,
        id: newId('i'),
        orderId: order.id,
        status: 'active',
        delivery: null,
        cancellation: null,
        transfer: null,
      });
    }
    row.status = 'confirmed';
    row.decision = { at: new Date().toISOString(), by: { id: user.id, name: user.name }, orderId: order.id, reason: null };
    const detail = toDetail(order);
    const finalOrder = { id: detail.id, totalCents: detail.totals.totalCents, dueCents: detail.totals.dueCents };
    return HttpResponse.json({ request: withMatches(row), order: detail, finalOrder });
  })),

  http.post(`${API}/order-requests/:id/decline`, async ({ request, params }) => {
    const { user, denied } = guard(request, 'requests:review');
    if (denied) return denied;
    await latency();
    const row = db.requests.find((candidate) => candidate.id === params.id);
    if (!row) return fail(404, 'NOT_FOUND', 'Pedido não encontrado.');
    if (row.status !== 'pending') return fail(409, 'ALREADY_DECIDED', 'Alguém já confirmou ou recusou este pedido.');
    const body = (await request.json()) as { reason?: string | null };
    row.status = 'declined';
    row.decision = { at: new Date().toISOString(), by: { id: user.id, name: user.name }, orderId: null, reason: body.reason?.trim() || null };
    return HttpResponse.json(withMatches(row));
  }),
];
