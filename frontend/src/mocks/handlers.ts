// Mocked API that follows docs/contrato-api.md, including totals, permissions
// and error codes, so the screens can be built before the backend exists.

import { delay, http, HttpResponse, type JsonBodyType } from 'msw';
import type {
  Campaign,
  CampaignInput,
  InstallmentStatus,
  DuplicateMatch,
  Item,
  NewItem,
  OrderDetail,
  OrderSummary,
  PaymentMethod,
  Person,
  Role,
  Summary,
  Totals,
  User,
} from '../api/types';
import { can, type Permission } from '../auth/permissions';
import { todayIso } from '../lib/dates';
import { normalizePixKey, PIX_KEY_ERROR } from '../lib/pix';
import { normalizeText } from '../lib/text';
import { idempotent } from './idempotency';
import { db, inactiveUserIds, newId, USERS, type ItemRow, type OrderRow } from './db';

const API = '/api';

// ?cenario=vazio | erro | lento on any URL switches the mock for screenshots and tests.
// ?cenario=desligado shows the public order page turned off.
// ?cenario=cheio fills the queue: more than one page, and the public page refuses new orders.
type Scenario = 'normal' | 'vazio' | 'erro' | 'lento' | 'desligado' | 'cheio';
const SCENARIOS: Scenario[] = ['vazio', 'erro', 'lento', 'desligado', 'cheio'];
export function scenario(): Scenario {
  const value = sessionStorage.getItem('mock-scenario');
  return SCENARIOS.find((option) => option === value) ?? 'normal';
}

export async function latency() {
  await delay(scenario() === 'lento' ? 4000 : 250 + Math.random() * 250);
}

export function fail(status: number, code: string, message: string, extra: object = {}) {
  return HttpResponse.json({ error: { code, message, ...extra } } as JsonBodyType, { status });
}

// --- auth ----------------------------------------------------------------

// Stands in for the HttpOnly refresh cookie: the real one is invisible to JavaScript.
const REFRESH_KEY = 'mock-refresh-user';

function issueSession(user: User) {
  sessionStorage.setItem(REFRESH_KEY, user.id);
  return { accessToken: `mock-token:${user.id}`, expiresIn: 900, user };
}

function currentUser(request: Request): User | null {
  const token = request.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  return USERS.find((user) => token === `mock-token:${user.id}` && !inactiveUserIds.has(user.id)) ?? null;
}

type Guarded = { user: User; denied?: never } | { user?: never; denied: Response };

export function guard(request: Request, permission?: Permission): Guarded {
  const user = currentUser(request);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sua sessão terminou. Entre de novo.') };
  if (permission && !can(user.role, permission)) {
    return { denied: fail(403, 'FORBIDDEN', 'Seu perfil não pode fazer isso.') };
  }
  return { user };
}

function guardRoles(request: Request, roles: Role[]): Guarded {
  const result = guard(request);
  if (result.user && !roles.includes(result.user.role)) {
    return { denied: fail(403, 'FORBIDDEN', 'Seu perfil não pode fazer isso.') };
  }
  return result;
}

// --- domain rules (the backend owns these; RN numbers from the requirements) ---

export function currentBatchId(): string | null {
  const today = todayIso();
  return db.campaign.batches.find((batch) => batch.startsOn <= today && today <= batch.endsOn)?.id ?? null;
}

function campaignResponse(): Campaign {
  return { ...db.campaign, currentBatchId: currentBatchId() };
}

/** Drops the internal foreign key before a row goes out in a response. */
function withoutOrderId<T extends { orderId: string }>(row: T): Omit<T, 'orderId'> {
  const copy: Partial<T> = { ...row };
  delete copy.orderId;
  return copy as Omit<T, 'orderId'>;
}

function orderItems(orderId: string): Item[] {
  return db.items.filter((item) => item.orderId === orderId).map(withoutOrderId);
}

function validPayments(orderId: string) {
  return db.payments.filter((payment) => payment.orderId === orderId && !payment.voided);
}

/** RN-17: totals are always calculated, never typed. */
function totalsFor(orderId: string): Totals {
  const totalCents = db.items
    .filter((item) => item.orderId === orderId && item.status === 'active')
    .reduce((sum, item) => sum + item.amountCents, 0);
  const paidCents = validPayments(orderId).reduce((sum, payment) => sum + payment.amountCents, 0);
  const status = paidCents >= totalCents && totalCents > 0 ? 'paid' : paidCents > 0 ? 'partial' : 'unpaid';
  return {
    totalCents,
    paidCents,
    dueCents: Math.max(totalCents - paidCents, 0),
    creditCents: Math.max(paidCents - totalCents, 0),
    status: totalCents === 0 && paidCents === 0 ? 'paid' : status,
  };
}

function toSummary(order: OrderRow): OrderSummary {
  const person = db.people.find((row) => row.id === order.personId)!;
  const batch = db.campaign.batches.find((row) => row.id === order.batchId)!;
  const items = orderItems(order.id);
  const totals = totalsFor(order.id);
  const promise = totals.status === 'paid' ? undefined : db.promises.get(order.id);
  const payments = validPayments(order.id).sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  return {
    id: order.id,
    person: { id: person.id, name: person.name, phone: person.phone },
    batch: { id: batch.id, number: batch.number },
    items,
    totals,
    promise: promise ? { ...promise, overdue: promise.dueOn < todayIso() } : null,
    lastPaymentOn: payments[0]?.paidOn ?? null,
    cancelled: !items.some((item) => item.status === 'active'),
    createdAt: order.createdAt,
  };
}

export function toDetail(order: OrderRow): OrderDetail {
  return {
    ...toSummary(order),
    note: order.note,
    createdBy: order.createdBy,
    payments: db.payments
      .filter((payment) => payment.orderId === order.id)
      .map(withoutOrderId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export function personResponse(personId: string): Person {
  const person = db.people.find((row) => row.id === personId)!;
  return {
    ...person,
    orders: db.orders.filter((order) => order.personId === personId).map((order) => ({ id: order.id, batchId: order.batchId })),
  };
}

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

/** RN-05: same phone, or a name that differs only by accents, case, a middle name or a typo. */
export function similarPeople(name: string, phone: string | null): DuplicateMatch[] {
  const target = normalizeText(name);
  const targetWords = target.split(/\s+/);
  return db.people.flatMap((person): DuplicateMatch[] => {
    if (phone && person.phone === phone) return [{ ...personResponse(person.id), reason: 'same_phone' }];
    const candidate = normalizeText(person.name);
    const words = candidate.split(/\s+/);
    const sameEnds = words[0] === targetWords[0] && words.at(-1) === targetWords.at(-1);
    if (sameEnds || levenshtein(candidate, target) <= 3) return [{ ...personResponse(person.id), reason: 'similar_name' }];
    return [];
  });
}

function matchesSearch(order: OrderRow, search: string): boolean {
  const person = db.people.find((row) => row.id === order.personId)!;
  const term = normalizeText(search);
  if (normalizeText(person.name).includes(term)) return true;
  return db.items.some((item) => item.orderId === order.id && item.forWhom && normalizeText(item.forWhom).includes(term));
}

/** RN-22: overdue promises first, then the largest amount due, then name. */
function byCollectionPriority(a: OrderSummary, b: OrderSummary): number {
  const overdue = Number(b.promise?.overdue ?? false) - Number(a.promise?.overdue ?? false);
  if (overdue !== 0) return overdue;
  const due = b.totals.dueCents - a.totals.dueCents;
  return due !== 0 ? due : a.person.name.localeCompare(b.person.name, 'pt-BR');
}

export function validateItems(items: NewItem[]): string | null {
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) return 'Escolha de 1 a 30 peças.';
  for (const item of items) {
    const type = db.campaign.garmentTypes.find((row) => row.id === item.garmentTypeId && row.active);
    const color = db.campaign.colors.find((row) => row.id === item.colorId && row.active);
    const sizes = item.kids ? db.campaign.kidsSizes : db.campaign.adultSizes;
    if (!type || !color || !sizes.includes(item.size)) return 'Alguma peça tem tipo, cor ou tamanho que não existe.';
    if (item.kids && !type.allowsKids) return `${type.name} não tem tamanho infantil.`;
  }
  return null;
}

function addItems(order: OrderRow, items: NewItem[]) {
  const batch = db.campaign.batches.find((row) => row.id === order.batchId)!;
  for (const item of items) {
    db.items.push({
      ...item,
      id: newId('i'),
      orderId: order.id,
      forWhom: item.forWhom?.trim() || null,
      amountCents: batch.prices.find((price) => price.garmentTypeId === item.garmentTypeId)?.amountCents ?? 0,
      status: 'active',
      delivery: null,
      cancellation: null,
      transfer: null,
    });
  }
}

export function findOrCreateOrder(personId: string, batchId: string, user: User): { order: OrderRow; created: boolean } {
  const existing = db.orders.find((order) => order.personId === personId && order.batchId === batchId);
  if (existing) return { order: existing, created: false };
  const order: OrderRow = {
    id: newId('o'),
    personId,
    batchId,
    note: null,
    createdAt: new Date().toISOString(),
    createdBy: { id: user.id, name: user.name },
  };
  db.orders.push(order);
  return { order, created: true };
}

function itemOwner(itemId: string): { item: ItemRow; order: OrderRow } | null {
  const item = db.items.find((row) => row.id === itemId);
  const order = item && db.orders.find((row) => row.id === item.orderId);
  return item && order ? { item, order } : null;
}

function summaryFor(batchId: string | null): Summary {
  const orders = db.orders
    .filter((order) => !batchId || order.batchId === batchId)
    .map(toSummary)
    .filter((order) => !order.cancelled);
  const money = orders.reduce(
    (sum, order) => ({
      soldCents: sum.soldCents + order.totals.totalCents,
      paidCents: sum.paidCents + order.totals.paidCents,
      dueCents: sum.dueCents + order.totals.dueCents,
      creditCents: sum.creditCents + order.totals.creditCents,
    }),
    { soldCents: 0, paidCents: 0, dueCents: 0, creditCents: 0 },
  );
  const remittances = db.remittances
    .filter((row) => !batchId || row.batchId === batchId)
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  const remittedCents = remittances.filter((row) => !row.voided).reduce((sum, row) => sum + row.amountCents, 0);
  const activeItems = orders.flatMap((order) => order.items.filter((item) => item.status === 'active'));

  const rowsByKey = new Map<string, Summary['grid']['rows'][number]>();
  for (const item of activeItems) {
    const key = `${item.garmentTypeId}|${item.colorId}|${item.kids}`;
    const row = rowsByKey.get(key) ?? { garmentTypeId: item.garmentTypeId, colorId: item.colorId, kids: item.kids, counts: {}, total: 0 };
    row.counts[item.size] = (row.counts[item.size] ?? 0) + 1;
    row.total += 1;
    rowsByKey.set(key, row);
  }
  const typeOrder = db.campaign.garmentTypes.map((type) => type.id);
  const colorOrder = db.campaign.colors.map((color) => color.id);
  const rows = [...rowsByKey.values()].sort(
    (a, b) =>
      typeOrder.indexOf(a.garmentTypeId) - typeOrder.indexOf(b.garmentTypeId) ||
      Number(a.kids) - Number(b.kids) ||
      colorOrder.indexOf(a.colorId) - colorOrder.indexOf(b.colorId),
  );

  // RN-29: a fixed amount stays as typed; the rest of the batch total is split
  // evenly among the others (leftover cents in the last of them). Each one is
  // remitted, ready (money collected) or short, comparing accumulated values.
  const batch = db.campaign.batches.find((row) => row.id === batchId);
  const all = batch?.installments ?? [];
  const fixedCents = all.reduce((sum, installment) => sum + (installment.amountCents ?? 0), 0);
  const evenIndexes = all.flatMap((installment, index) => (installment.amountCents == null ? [index] : []));
  const restCents = Math.max(money.soldCents - fixedCents, 0);
  const share = evenIndexes.length > 0 ? Math.floor(restCents / evenIndexes.length) : 0;
  let cumulative = 0;
  const installments = all.map((installment, index) => {
    const amountCents =
      installment.amountCents ?? (index === evenIndexes.at(-1) ? restCents - share * (evenIndexes.length - 1) : share);
    cumulative += amountCents;
    const status: InstallmentStatus =
      remittedCents >= cumulative ? 'remitted' : money.paidCents >= cumulative ? 'ready' : 'short';
    return {
      number: installment.number,
      dueOn: installment.dueOn,
      amountCents,
      status,
      missingCents: Math.min(Math.max(cumulative - remittedCents, 0), amountCents),
    };
  });

  return {
    batchId,
    people: {
      paid: orders.filter((order) => order.totals.status === 'paid').length,
      partial: orders.filter((order) => order.totals.status === 'partial').length,
      unpaid: orders.filter((order) => order.totals.status === 'unpaid').length,
    },
    money: { ...money, remittedCents },
    items: { sold: activeItems.length, delivered: activeItems.filter((item) => item.delivery).length },
    pendingRequests: pendingRequestsFor(batchId),
    installments,
    remittances,
    grid: { rows, total: activeItems.length },
  };
}

/** RN-40: public orders still waiting, counted apart from everything else. */
function pendingRequestsFor(batchId: string | null): Summary['pendingRequests'] {
  const pending = db.requests.filter((row) => row.status === 'pending' && (!batchId || row.batch.id === batchId));
  return {
    orders: pending.length,
    items: pending.reduce((sum, row) => sum + row.items.length, 0),
    totalCents: pending.reduce((sum, row) => sum + row.totalCents, 0),
  };
}

const EMPTY_SUMMARY: Summary = {
  batchId: null,
  people: { paid: 0, partial: 0, unpaid: 0 },
  money: { soldCents: 0, paidCents: 0, dueCents: 0, creditCents: 0, remittedCents: 0 },
  items: { sold: 0, delivered: 0 },
  pendingRequests: { orders: 0, items: 0, totalCents: 0 },
  installments: [],
  remittances: [],
  grid: { rows: [], total: 0 },
};

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const LOGO_KEY = 'mock-logo';
db.campaign.branding.logoUrl = sessionStorage.getItem(LOGO_KEY);

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
const LOGO_MAX_BYTES = 1024 * 1024;

function validateCampaign(body: CampaignInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!body.name?.trim()) errors.name = 'Dê um nome para o evento.';
  if (!body.branding?.organizationName?.trim()) errors['branding.organizationName'] = 'Diga o nome do grupo.';
  if (!body.branding?.pdfTitle?.trim()) errors['branding.pdfTitle'] = 'Dê um título para o PDF.';
  if (body.pix) {
    if (normalizePixKey(body.pix.keyType, body.pix.key) !== body.pix.key) errors['pix.key'] = PIX_KEY_ERROR[body.pix.keyType];
    if (!body.pix.holder?.trim()) errors['pix.holder'] = 'Diga em nome de quem está a chave.';
  }
  if (!body.chargeMessageTemplate?.includes('{valor}')) errors.chargeMessageTemplate = 'A mensagem precisa ter {valor}.';
  if (!body.confirmationMessageTemplate?.includes('{valor}')) errors.confirmationMessageTemplate = 'A mensagem precisa ter {valor}.';
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(body.selfOrder?.slug ?? '')) errors['selfOrder.slug'] = 'De 3 a 40 letras minúsculas, números ou hífens.';
  if (body.selfOrder?.enabled && !body.selfOrder.whatsAppPhone) errors['selfOrder.whatsAppPhone'] = 'Informe o WhatsApp que recebe os pedidos.';
  return errors;
}

// --- handlers ---------------------------------------------------------------

export const handlers = [
  http.post(`${API}/auth/login`, async ({ request }) => {
    await latency();
    const body = (await request.json()) as { email?: string; password?: string };
    const user = USERS.find((row) => row.email === body.email?.trim().toLowerCase());
    // Mock only: any password with 4+ characters works for the demo users.
    if (!user || inactiveUserIds.has(user.id) || (body.password ?? '').length < 4) {
      return fail(401, 'INVALID_CREDENTIALS', 'E-mail ou senha não conferem.');
    }
    return HttpResponse.json(issueSession(user));
  }),

  http.post(`${API}/auth/refresh`, async () => {
    await delay(150);
    const user = USERS.find((row) => row.id === sessionStorage.getItem(REFRESH_KEY) && !inactiveUserIds.has(row.id));
    if (!user) return fail(401, 'SESSION_EXPIRED', 'Sua sessão terminou. Entre de novo.');
    return HttpResponse.json(issueSession(user));
  }),

  http.post(`${API}/auth/logout`, () => {
    sessionStorage.removeItem(REFRESH_KEY);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${API}/me`, ({ request }) => {
    const { user, denied } = guard(request);
    return denied ?? HttpResponse.json(user);
  }),

  http.get(`${API}/campaigns/current`, async ({ request }) => {
    const { denied } = guard(request);
    if (denied) return denied;
    await latency();
    return HttpResponse.json(campaignResponse());
  }),

  http.put(`${API}/campaigns/current`, async ({ request }) => {
    const { denied } = guard(request, 'campaign:configure');
    if (denied) return denied;
    await latency();
    const body = (await request.json()) as CampaignInput;
    const fieldErrors = validateCampaign(body);
    if (Object.keys(fieldErrors).length > 0) {
      return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields: fieldErrors });
    }
    const usedTypes = new Set(db.items.map((item) => item.garmentTypeId));
    const usedColors = new Set(db.items.map((item) => item.colorId));
    const removedInUse = [
      ...db.campaign.garmentTypes.filter((type) => usedTypes.has(type.id) && !body.garmentTypes.some((row) => row.id === type.id)),
      ...db.campaign.colors.filter((color) => usedColors.has(color.id) && !body.colors.some((row) => row.id === color.id)),
    ];
    if (removedInUse.length > 0) {
      return fail(409, 'IN_USE', `${removedInUse.map((row) => row.name).join(', ')} já tem peças vendidas. Desative em vez de remover.`, {
        details: { items: removedInUse.map((row) => row.id) },
      });
    }
    const withIds = <T extends { id?: string }>(rows: T[], prefix: string) => rows.map((row) => ({ ...row, id: row.id || newId(prefix) }));
    db.campaign = {
      ...body,
      id: db.campaign.id,
      branding: { ...body.branding, logoUrl: db.campaign.branding.logoUrl },
      garmentTypes: withIds(body.garmentTypes, 't'),
      colors: withIds(body.colors, 'c'),
      batches: withIds(body.batches, 'b'),
    };
    return HttpResponse.json(campaignResponse());
  }),

  http.put(`${API}/campaigns/current/logo`, async ({ request }) => {
    const { denied } = guard(request, 'campaign:configure');
    if (denied) return denied;
    await latency();
    const file = (await request.formData()).get('file');
    if (!(file instanceof File) || !LOGO_TYPES.includes(file.type)) {
      return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields: { file: 'Use uma imagem PNG, JPG ou WebP.' } });
    }
    if (file.size > LOGO_MAX_BYTES) return fail(413, 'FILE_TOO_LARGE', 'A imagem pode ter até 1 MB.');
    // Mock only: the real backend re-encodes the image and serves it from its own
    // URL. Here it becomes a data URL kept for the tab, so it survives a reload.
    const logoUrl = await readAsDataUrl(file);
    sessionStorage.setItem(LOGO_KEY, logoUrl);
    db.campaign.branding.logoUrl = logoUrl;
    return HttpResponse.json(campaignResponse());
  }),

  http.delete(`${API}/campaigns/current/logo`, async ({ request }) => {
    const { denied } = guard(request, 'campaign:configure');
    if (denied) return denied;
    await latency();
    sessionStorage.removeItem(LOGO_KEY);
    db.campaign.branding.logoUrl = null;
    return HttpResponse.json(campaignResponse());
  }),

  http.get(`${API}/people`, async ({ request }) => {
    const { denied } = guard(request);
    if (denied) return denied;
    await latency();
    const search = new URL(request.url).searchParams.get('search')?.trim() ?? '';
    if (search.length < 2) return HttpResponse.json([]);
    const term = normalizeText(search);
    const digits = search.replace(/\D/g, '');
    const found = db.people
      .filter((person) => normalizeText(person.name).includes(term) || (digits.length >= 4 && person.phone?.includes(digits)))
      .slice(0, 20)
      .map((person) => personResponse(person.id));
    return HttpResponse.json(found);
  }),

  http.post(`${API}/people`, idempotent(async ({ request }) => {
    const { denied } = guard(request, 'orders:create');
    if (denied) return denied;
    await latency();
    const body = (await request.json()) as { name?: string; phone?: string | null; confirmDuplicate?: boolean };
    const name = (body.name ?? '').replace(/\s+/g, ' ').trim();
    const phone = body.phone ? body.phone.replace(/\D/g, '') : null;
    const fields: Record<string, string> = {};
    if (name.replace(/[^\p{L}]/gu, '').length < 3) fields.name = 'Escreva o nome completo.';
    if (phone && phone.length !== 10 && phone.length !== 11) fields.phone = 'Telefone precisa ter DDD e 10 ou 11 dígitos.';
    if (Object.keys(fields).length > 0) return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields });
    if (!body.confirmDuplicate) {
      const matches = similarPeople(name, phone);
      if (matches.length > 0) {
        return fail(409, 'POSSIBLE_DUPLICATE', 'Já existe alguém parecido. Confira antes de cadastrar.', { details: { matches } });
      }
    }
    const person = { id: newId('p'), name, phone };
    db.people.push(person);
    return HttpResponse.json(personResponse(person.id), { status: 201 });
  })),

  http.get(`${API}/orders`, async ({ request }) => {
    const { denied } = guard(request);
    if (denied) return denied;
    await latency();
    if (scenario() === 'erro') return fail(500, 'UNEXPECTED', 'O servidor não respondeu. Tente de novo em instantes.');
    if (scenario() === 'vazio') return HttpResponse.json([]);
    const params = new URL(request.url).searchParams;
    const batchId = params.get('batchId');
    const search = params.get('search')?.trim();
    const status = params.get('status');
    let orders = db.orders
      .filter((order) => !batchId || order.batchId === batchId)
      .filter((order) => !search || matchesSearch(order, search))
      .map(toSummary)
      .filter((order) => params.get('includeCancelled') === 'true' || !order.cancelled);
    if (status === 'owing') orders = orders.filter((order) => order.totals.status !== 'paid');
    else if (status) orders = orders.filter((order) => order.totals.status === status);
    if (params.get('hasPromise') === 'true') orders = orders.filter((order) => order.promise);
    if (params.get('pendingDelivery') === 'true') {
      orders = orders.filter((order) => order.items.some((item) => item.status === 'active' && !item.delivery));
    }
    orders.sort(
      params.get('sort') === 'collection'
        ? byCollectionPriority
        : (a, b) => a.person.name.localeCompare(b.person.name, 'pt-BR'),
    );
    return HttpResponse.json(orders);
  }),

  http.get(`${API}/orders/:id`, async ({ request, params }) => {
    const { denied } = guard(request);
    if (denied) return denied;
    await latency();
    const order = db.orders.find((row) => row.id === params.id);
    return order ? HttpResponse.json(toDetail(order)) : fail(404, 'NOT_FOUND', 'Pedido não encontrado.');
  }),

  http.post(`${API}/orders`, idempotent(async ({ request }) => {
    const { user, denied } = guard(request, 'orders:create');
    if (denied) return denied;
    await latency();
    const body = (await request.json()) as { personId: string; batchId: string | null; note: string | null; items: NewItem[] };
    if (!db.people.some((person) => person.id === body.personId)) return fail(404, 'NOT_FOUND', 'Pessoa não encontrada.');
    const current = currentBatchId();
    const batchId = body.batchId ?? current;
    if (!batchId) return fail(422, 'NO_CURRENT_BATCH', 'Nenhum lote está aberto hoje.');
    if (batchId !== current && user.role !== 'admin') {
      return fail(403, 'FORBIDDEN', 'Só a administração lança pedido fora do lote atual.');
    }
    const invalid = validateItems(body.items);
    if (invalid) return fail(400, 'VALIDATION_ERROR', invalid);
    const { order, created } = findOrCreateOrder(body.personId, batchId, user);
    if (body.note?.trim()) order.note = body.note.trim();
    addItems(order, body.items);
    return HttpResponse.json(toDetail(order), { status: created ? 201 : 200 });
  })),

  http.post(`${API}/items/:id/cancel`, async ({ request, params }) => {
    const { user, denied } = guard(request, 'items:change');
    if (denied) return denied;
    await latency();
    const found = itemOwner(String(params.id));
    if (!found) return fail(404, 'NOT_FOUND', 'Peça não encontrada.');
    if (found.item.status !== 'active') return fail(409, 'ITEM_NOT_ACTIVE', 'Esta peça já foi cancelada ou repassada.');
    if (found.item.delivery) return fail(409, 'ITEM_DELIVERED', 'Esta peça já foi entregue. Desfaça a entrega antes.');
    const body = (await request.json()) as { reason?: string | null };
    found.item.status = 'cancelled';
    found.item.cancellation = { at: new Date().toISOString(), by: { id: user.id, name: user.name }, reason: body.reason?.trim() || null };
    return HttpResponse.json(toDetail(found.order));
  }),

  http.post(`${API}/items/:id/transfer`, async ({ request, params }) => {
    const { user, denied } = guard(request, 'items:change');
    if (denied) return denied;
    await latency();
    const found = itemOwner(String(params.id));
    if (!found) return fail(404, 'NOT_FOUND', 'Peça não encontrada.');
    if (found.item.status !== 'active') return fail(409, 'ITEM_NOT_ACTIVE', 'Esta peça já foi cancelada ou repassada.');
    if (found.item.delivery) return fail(409, 'ITEM_DELIVERED', 'Esta peça já foi entregue. Desfaça a entrega antes.');
    const { personId } = (await request.json()) as { personId: string };
    const person = db.people.find((row) => row.id === personId);
    if (!person) return fail(404, 'NOT_FOUND', 'Pessoa não encontrada.');
    if (person.id === found.order.personId) return fail(422, 'SAME_PERSON', 'A peça já é desta pessoa.');
    const { order: target } = findOrCreateOrder(person.id, found.order.batchId, user);
    const copy: ItemRow = { ...found.item, id: newId('i'), orderId: target.id, cancellation: null, transfer: null };
    db.items.push(copy);
    found.item.status = 'transferred';
    found.item.transfer = {
      at: new Date().toISOString(),
      by: { id: user.id, name: user.name },
      toPerson: { id: person.id, name: person.name },
      toOrderId: target.id,
    };
    return HttpResponse.json({ from: toDetail(found.order), to: toDetail(target) });
  }),

  http.put(`${API}/orders/:id/promise`, async ({ request, params }) => {
    const { user, denied } = guard(request, 'promises:change');
    if (denied) return denied;
    await latency();
    const order = db.orders.find((row) => row.id === params.id);
    if (!order) return fail(404, 'NOT_FOUND', 'Pedido não encontrado.');
    const body = (await request.json()) as { dueOn: string; note: string | null };
    if (!body.dueOn || body.dueOn < todayIso()) {
      return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields: { dueOn: 'Escolha hoje ou uma data futura.' } });
    }
    if (totalsFor(order.id).status === 'paid') return fail(422, 'ORDER_ALREADY_PAID', 'Este pedido já está pago.');
    db.promises.set(order.id, { dueOn: body.dueOn, note: body.note?.trim() || null, createdBy: { id: user.id, name: user.name } });
    return HttpResponse.json(toDetail(order));
  }),

  http.delete(`${API}/orders/:id/promise`, async ({ request, params }) => {
    const { denied } = guard(request, 'promises:change');
    if (denied) return denied;
    await latency();
    const order = db.orders.find((row) => row.id === params.id);
    if (!order) return fail(404, 'NOT_FOUND', 'Pedido não encontrado.');
    db.promises.delete(order.id);
    return HttpResponse.json(toDetail(order));
  }),

  http.post(`${API}/orders/:id/payments`, idempotent(async ({ request, params }) => {
    const { user, denied } = guard(request, 'payments:register');
    if (denied) return denied;
    await latency();
    const order = db.orders.find((row) => row.id === params.id);
    if (!order) return fail(404, 'NOT_FOUND', 'Pedido não encontrado.');
    const body = (await request.json()) as { amountCents: number; paidOn: string; method: PaymentMethod; note: string | null };
    if (!Number.isInteger(body.amountCents) || body.amountCents === 0) {
      return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields: { amountCents: 'Digite um valor.' } });
    }
    if (body.paidOn > todayIso()) {
      return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields: { paidOn: 'A data não pode ser no futuro.' } });
    }
    if (body.amountCents < 0 && -body.amountCents > totalsFor(order.id).paidCents) {
      return fail(422, 'REFUND_EXCEEDS_PAID', 'A devolução é maior do que o valor pago.');
    }
    db.payments.push({
      id: newId('pg'),
      orderId: order.id,
      amountCents: body.amountCents,
      paidOn: body.paidOn,
      method: body.method,
      note: body.note?.trim() || null,
      receivedBy: { id: user.id, name: user.name },
      createdAt: new Date().toISOString(),
      voided: null,
    });
    if (totalsFor(order.id).status === 'paid') db.promises.delete(order.id);
    return HttpResponse.json(toDetail(order), { status: 201 });
  })),

  http.post(`${API}/payments/:id/void`, async ({ request, params }) => {
    const { user, denied } = guard(request, 'payments:void');
    if (denied) return denied;
    await latency();
    const payment = db.payments.find((row) => row.id === params.id);
    if (!payment) return fail(404, 'NOT_FOUND', 'Pagamento não encontrado.');
    if (payment.voided) return fail(409, 'ALREADY_VOIDED', 'Este pagamento já foi desfeito.');
    const body = (await request.json()) as { reason?: string | null };
    payment.voided = { at: new Date().toISOString(), by: { id: user.id, name: user.name }, reason: body.reason?.trim() || null };
    return HttpResponse.json(toDetail(db.orders.find((row) => row.id === payment.orderId)!));
  }),

  http.post(`${API}/orders/:id/deliveries`, idempotent(async ({ request, params }) => {
    const { user, denied } = guard(request, 'deliveries:register');
    if (denied) return denied;
    await latency();
    const order = db.orders.find((row) => row.id === params.id);
    if (!order) return fail(404, 'NOT_FOUND', 'Pedido não encontrado.');
    const body = (await request.json()) as { itemIds: string[]; pickedUpBy: string };
    const pickedUpBy = body.pickedUpBy?.trim() ?? '';
    if (!body.itemIds?.length || !pickedUpBy) {
      return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields: { pickedUpBy: 'Diga quem retirou.' } });
    }
    const items = body.itemIds.map((id) => db.items.find((row) => row.id === id));
    if (items.some((item) => !item || item.orderId !== order.id)) {
      return fail(422, 'ITEM_FROM_OTHER_ORDER', 'Alguma peça não é deste pedido.');
    }
    if (items.some((item) => item!.status !== 'active')) return fail(409, 'ITEM_NOT_ACTIVE', 'Alguma peça foi cancelada ou repassada.');
    const delivered = items.filter((item) => item!.delivery).map((item) => item!.id);
    if (delivered.length > 0) {
      return fail(409, 'ALREADY_DELIVERED', 'Alguma peça já foi entregue.', { details: { itemIds: delivered } });
    }
    const deliveredAt = new Date().toISOString();
    for (const item of items) item!.delivery = { pickedUpBy, deliveredAt, deliveredBy: { id: user.id, name: user.name } };
    return HttpResponse.json(toDetail(order));
  })),

  http.delete(`${API}/items/:id/delivery`, async ({ request, params }) => {
    const { denied } = guardRoles(request, ['admin', 'coordinator']);
    if (denied) return denied;
    await latency();
    const found = itemOwner(String(params.id));
    if (!found) return fail(404, 'NOT_FOUND', 'Peça não encontrada.');
    if (!found.item.delivery) return fail(409, 'NOT_DELIVERED', 'Esta peça ainda não foi entregue.');
    found.item.delivery = null;
    return HttpResponse.json(toDetail(found.order));
  }),

  http.post(`${API}/batches/:id/remittances`, idempotent(async ({ request, params }) => {
    const { user, denied } = guard(request, 'remittances:register');
    if (denied) return denied;
    await latency();
    const batch = db.campaign.batches.find((row) => row.id === params.id);
    if (!batch) return fail(404, 'NOT_FOUND', 'Lote não encontrado.');
    const body = (await request.json()) as { amountCents: number; paidOn: string; note: string | null };
    if (!Number.isInteger(body.amountCents) || body.amountCents <= 0) {
      return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields: { amountCents: 'Digite um valor.' } });
    }
    if (!body.paidOn || body.paidOn > todayIso()) {
      return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields: { paidOn: 'A data não pode ser no futuro.' } });
    }
    db.remittances.push({
      id: newId('r'),
      batchId: batch.id,
      amountCents: body.amountCents,
      paidOn: body.paidOn,
      note: body.note?.trim() || null,
      registeredBy: { id: user.id, name: user.name },
      createdAt: new Date().toISOString(),
      voided: null,
    });
    return HttpResponse.json(summaryFor(batch.id), { status: 201 });
  })),

  http.post(`${API}/remittances/:id/void`, async ({ request, params }) => {
    const { user, denied } = guard(request, 'remittances:void');
    if (denied) return denied;
    await latency();
    const remittance = db.remittances.find((row) => row.id === params.id);
    if (!remittance) return fail(404, 'NOT_FOUND', 'Repasse não encontrado.');
    if (remittance.voided) return fail(409, 'ALREADY_VOIDED', 'Este repasse já foi desfeito.');
    const body = (await request.json()) as { reason?: string | null };
    remittance.voided = { at: new Date().toISOString(), by: { id: user.id, name: user.name }, reason: body.reason?.trim() || null };
    return HttpResponse.json(summaryFor(remittance.batchId));
  }),

  http.get(`${API}/summary`, async ({ request }) => {
    const { denied } = guard(request);
    if (denied) return denied;
    await latency();
    if (scenario() === 'erro') return fail(500, 'UNEXPECTED', 'O servidor não respondeu. Tente de novo em instantes.');
    const batchId = new URL(request.url).searchParams.get('batchId');
    if (scenario() === 'vazio') return HttpResponse.json({ ...EMPTY_SUMMARY, batchId });
    return HttpResponse.json(summaryFor(batchId));
  }),
];
