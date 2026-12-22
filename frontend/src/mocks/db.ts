// In-memory database for the mocked API. Every name, phone and e-mail here is
// invented (RN-33); phones use the non-existent area code 00 on purpose.
// Delete this folder once the real backend serves every endpoint.

import type { Campaign, Item, OrderRequest, Payment, PaymentMethod, PricedItem, Remittance, User, UserRef } from '../api/types';
import { DEFAULT_CHARGE_TEMPLATE, DEFAULT_CONFIRMATION_TEMPLATE } from '../lib/messages';
import { addDays, todayIso } from '../lib/dates';

export interface PersonRow {
  id: string;
  name: string;
  phone: string | null;
}

export interface OrderRow {
  id: string;
  personId: string;
  batchId: string;
  note: string | null;
  createdAt: string;
  createdBy: UserRef;
}

export interface ItemRow extends Item {
  orderId: string;
}

export interface PaymentRow extends Payment {
  orderId: string;
}

export interface PromiseRow {
  dueOn: string;
  note: string | null;
  createdBy: UserRef;
}

/** A public order waiting for the team; matches are computed on each read. */
export type OrderRequestRow = Omit<OrderRequest, 'matches'>;

export const USERS: User[] = [
  { id: 'u-admin', name: 'Daniel Prado', email: 'admin@exemplo.org', role: 'admin' },
  { id: 'u-secretary', name: 'Marta Ribeiro', email: 'secretaria@exemplo.org', role: 'secretary' },
  { id: 'u-treasurer', name: 'Jonas Freitas', email: 'tesouraria@exemplo.org', role: 'treasurer' },
  { id: 'u-coordinator', name: 'Paulo Mendes', email: 'entrega@exemplo.org', role: 'coordinator' },
  { id: 'u-viewer', name: 'Lia Campos', email: 'leitura@exemplo.org', role: 'viewer' },
  { id: 'u-former', name: 'Rita Gomes', email: 'antiga@exemplo.org', role: 'secretary' },
];

/** Deactivated accounts cannot sign in (Users screen, contract section 12). */
export const inactiveUserIds = new Set<string>(['u-former']);

const FIRST_NAMES = [
  'Ana Beatriz', 'Bruno', 'Camila', 'Davi', 'Eduarda', 'Felipe', 'Gabriela', 'Henrique', 'Isabela', 'João Pedro',
  'Larissa', 'Mateus', 'Natália', 'Otávio', 'Priscila', 'Rafael', 'Sara', 'Thiago', 'Vitória', 'Yasmin',
  'Alice', 'Caio', 'Débora', 'Elias', 'Fernanda', 'Gustavo', 'Helena', 'Igor', 'Júlia', 'Lucas',
  'Mariana', 'Nicolas', 'Olívia', 'Pedro Henrique', 'Rebeca', 'Samuel', 'Talita', 'Vinícius', 'Raquel', 'Leonardo',
  'Lívia', 'Marcos', 'Ester', 'Daniela', 'Moisés', 'Noemi',
];
const LAST_NAMES = [
  'Lima', 'Carvalho', 'Souza', 'Almeida', 'Rocha', 'Teixeira', 'Martins', 'Barbosa', 'Pereira', 'Moreira',
  'Nunes', 'Cardoso', 'Ferraz', 'Gomes', 'Pires', 'Duarte', 'Campos', 'Moura', 'Batista', 'Fonseca',
];
const KID_NAMES = ['Lucas', 'Manu', 'Theo', 'Laura', 'Benício', 'Cecília', 'Gael', 'Lorena'];

// Deterministic random, so the demo data is the same on every load.
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(random: () => number, options: [T, number][]): T {
  const total = options.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [value, weight] of options) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return options[options.length - 1][0];
}

function buildCampaign(today: string): Omit<Campaign, 'currentBatchId'> {
  const prices = (normal: number, oversize: number, dress: number) => [
    { garmentTypeId: 't-normal', amountCents: normal },
    { garmentTypeId: 't-oversize', amountCents: oversize },
    { garmentTypeId: 't-vestido', amountCents: dress },
  ];
  return {
    id: 'camp-2027',
    name: 'Camisetas 2027',
    year: 2027,
    // Invented group: the real brand of whoever uses the app is set on the Campanha screen.
    branding: {
      organizationName: 'Juventude Exemplo',
      congregation: 'Congregação Central',
      logoUrl: null,
      pdfTitle: 'Pedido e pagamento de camisetas',
    },
    pix: { keyType: 'email', key: 'pix@exemplo.org', holder: 'Tesouraria Exemplo', bank: null },
    chargeMessageTemplate: DEFAULT_CHARGE_TEMPLATE,
    confirmationMessageTemplate: DEFAULT_CONFIRMATION_TEMPLATE,
    selfOrder: { enabled: true, slug: 'juventude-exemplo', whatsAppPhone: '00990001234' },
    garmentTypes: [
      { id: 't-normal', name: 'Normal', allowsKids: true, active: true },
      { id: 't-oversize', name: 'Oversize', allowsKids: true, active: true },
      { id: 't-vestido', name: 'Vestido', allowsKids: false, active: true },
    ],
    colors: [
      { id: 'c-areia', name: 'Areia', hex: '#C8B48E', active: true },
      { id: 'c-oceano', name: 'Oceano', hex: '#3F7FB5', active: true },
    ],
    adultSizes: ['PP', 'P', 'M', 'G', 'GG', 'EG', 'EXG', 'G2', 'G3'],
    kidsSizes: ['1', '2', '4', '6', '8', '10', '12', '14', '16'],
    batches: [
      {
        id: 'b-1',
        number: 1,
        startsOn: addDays(today, -80),
        endsOn: addDays(today, -45),
        prices: prices(4500, 5000, 7500),
        installments: [
          { number: 1, dueOn: addDays(today, -30) },
          { number: 2, dueOn: addDays(today, 6) },
        ],
      },
      {
        id: 'b-2',
        number: 2,
        startsOn: addDays(today, -44),
        endsOn: addDays(today, 15),
        prices: prices(5500, 6000, 8500),
        installments: [{ number: 1, dueOn: addDays(today, 25) }],
      },
      {
        id: 'b-3',
        number: 3,
        startsOn: addDays(today, 16),
        endsOn: addDays(today, 45),
        prices: prices(6000, 6500, 9000),
        installments: [{ number: 1, dueOn: addDays(today, 55) }],
      },
    ],
  };
}

function seed() {
  const random = createRandom(2027);
  const today = todayIso();
  const campaign = buildCampaign(today);
  const people: PersonRow[] = [];
  const orders: OrderRow[] = [];
  const items: ItemRow[] = [];
  const payments: PaymentRow[] = [];
  const promises = new Map<string, PromiseRow>();
  const secretary = USERS[1];
  const treasurer = USERS[2];
  const coordinator = USERS[3];

  FIRST_NAMES.forEach((first, index) => {
    const last = LAST_NAMES[index % LAST_NAMES.length];
    const second = LAST_NAMES[(index * 7 + 3) % LAST_NAMES.length];
    const hasPhone = index % 9 !== 4;
    people.push({
      id: `p-${index + 1}`,
      name: index % 3 === 0 ? `${first} ${second} ${last}` : `${first} ${last}`,
      phone: hasPhone ? `00${String(990000000 + index * 7919).slice(0, 9)}` : null,
    });
  });
  // A near-duplicate on purpose, so the "possible duplicate" warning can be seen.
  people.push({ id: 'p-dup', name: 'Ana Beatriz Lima', phone: null });

  let itemCounter = 0;
  let paymentCounter = 0;

  people.slice(0, 44).forEach((person, index) => {
    const batch = index < 38 ? campaign.batches[0] : campaign.batches[1];
    const orderId = `o-${index + 1}`;
    const createdOn = addDays(batch.startsOn, Math.floor(random() * 20));
    orders.push({
      id: orderId,
      personId: person.id,
      batchId: batch.id,
      note: null,
      createdAt: `${createdOn}T19:${String(10 + (index % 40)).padStart(2, '0')}:00-03:00`,
      createdBy: secretary,
    });

    const itemCount = pickWeighted(random, [[1, 45], [2, 30], [3, 15], [4, 10]]);
    let orderTotal = 0;
    for (let n = 0; n < itemCount; n++) {
      const type = pickWeighted(random, [['t-normal', 60], ['t-oversize', 25], ['t-vestido', 15]]);
      const kids = type !== 't-vestido' && n > 0 && random() < 0.35;
      const size = kids
        ? pickWeighted(random, [['2', 1], ['4', 2], ['6', 3], ['8', 3], ['10', 3], ['12', 2], ['14', 1]])
        : pickWeighted(random, [['PP', 1], ['P', 4], ['M', 7], ['G', 6], ['GG', 3], ['EG', 1], ['G2', 1]]);
      const amountCents = batch.prices.find((price) => price.garmentTypeId === type)?.amountCents ?? 0;
      orderTotal += amountCents;
      items.push({
        id: `i-${++itemCounter}`,
        orderId,
        garmentTypeId: type,
        colorId: random() < 0.5 ? 'c-areia' : 'c-oceano',
        size,
        kids,
        amountCents,
        forWhom: kids ? KID_NAMES[itemCounter % KID_NAMES.length] : null,
        status: 'active',
        delivery: null,
        cancellation: null,
        transfer: null,
      });
    }

    const paymentProfile = pickWeighted(random, [['paid', 58], ['partial', 25], ['unpaid', 17]]);
    const method = pickWeighted<PaymentMethod>(random, [['pix', 70], ['cash', 25], ['card', 5]]);
    const addPayment = (amountCents: number, paidOn: string) =>
      payments.push({
        id: `pg-${++paymentCounter}`,
        orderId,
        amountCents,
        paidOn,
        method,
        note: null,
        receivedBy: treasurer,
        createdAt: `${paidOn}T20:00:00-03:00`,
        voided: null,
      });

    if (paymentProfile === 'paid') {
      if (orderTotal > 9000 && random() < 0.6) {
        const half = Math.round(orderTotal / 2 / 100) * 100;
        addPayment(half, addDays(createdOn, 3));
        addPayment(orderTotal - half, addDays(createdOn, 30));
      } else {
        addPayment(orderTotal, addDays(createdOn, 2));
      }
    } else if (paymentProfile === 'partial') {
      addPayment(Math.max(1000, Math.round((orderTotal * 0.4) / 500) * 500), addDays(createdOn, 4));
    }

    // Older paid orders already picked up part of their items.
    if (batch.number === 1 && paymentProfile === 'paid' && random() < 0.55) {
      for (const item of items.filter((row) => row.orderId === orderId)) {
        item.delivery = {
          pickedUpBy: random() < 0.8 ? person.name : 'Mãe',
          deliveredAt: `${addDays(today, -6)}T20:3${itemCounter % 10}:00-03:00`,
          deliveredBy: coordinator,
        };
      }
    }
  });

  // Promises: one already overdue, two still ahead.
  const owing = orders.filter((order) => {
    const total = items.filter((item) => item.orderId === order.id).reduce((sum, item) => sum + item.amountCents, 0);
    const paid = payments.filter((payment) => payment.orderId === order.id).reduce((sum, p) => sum + p.amountCents, 0);
    return paid < total;
  });
  const promiseDates = [addDays(today, -3), addDays(today, 4), addDays(today, 12)];
  owing.slice(0, 3).forEach((order, index) => {
    promises.set(order.id, {
      dueOn: promiseDates[index],
      note: index === 0 ? 'Disse que paga quando receber o salário' : null,
      createdBy: treasurer,
    });
  });

  // One cancelled item and one item passed on to someone else (RN-12, RN-13).
  const cancelled = items.find((item) => item.orderId === 'o-5');
  if (cancelled) {
    cancelled.status = 'cancelled';
    cancelled.cancellation = { at: `${addDays(today, -40)}T19:00:00-03:00`, by: secretary, reason: 'Desistiu do tamanho' };
  }

  // The first installment of batch 1 was already passed on to the supplier (RN-29).
  const firstBatchOrders = new Set(orders.filter((order) => order.batchId === 'b-1').map((order) => order.id));
  const firstBatchSold = items
    .filter((item) => item.status === 'active' && firstBatchOrders.has(item.orderId))
    .reduce((sum, item) => sum + item.amountCents, 0);
  const remittances: Remittance[] = [
    {
      id: 'r-1',
      batchId: 'b-1',
      amountCents: Math.floor(firstBatchSold / 2),
      paidOn: addDays(today, -31),
      note: 'Transferência para o fornecedor',
      registeredBy: treasurer,
      createdAt: `${addDays(today, -31)}T10:00:00-03:00`,
      voided: null,
    },
  ];

  const requests = seedRequests(campaign, people);

  return { campaign, people, orders, items, payments, promises, remittances, requests };
}

export const db = seed();

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * Three public orders waiting in the current batch: one with the phone of someone
 * who already ordered in it, one with a similar name, and one new person (RN-41).
 */
function seedRequests(campaign: Omit<Campaign, 'currentBatchId'>, people: PersonRow[]): OrderRequestRow[] {
  const batch = campaign.batches[1];
  const price = (typeId: string) => batch.prices.find((row) => row.garmentTypeId === typeId)?.amountCents ?? 0;
  const item = (garmentTypeId: string, colorId: string, size: string, kids = false, forWhom: string | null = null): PricedItem => ({
    garmentTypeId,
    colorId,
    size,
    kids,
    forWhom,
    amountCents: price(garmentTypeId),
  });
  const request = (id: string, code: string, name: string, phone: string, minutesAgo: number, items: PricedItem[]): OrderRequestRow => ({
    id,
    code,
    name,
    phone,
    batch: { id: batch.id, number: batch.number, endsOn: batch.endsOn },
    items,
    totalCents: items.reduce((sum, row) => sum + row.amountCents, 0),
    createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    status: 'pending',
    decision: null,
  });
  const samePhone = people[39];
  const [first, ...rest] = people[2].name.split(' ');
  return [
    request('rq-1', 'K7QM4P', 'Bianca Quintela', '00990017001', 12, [item('t-normal', 'c-areia', 'M'), item('t-vestido', 'c-oceano', 'P')]),
    request('rq-2', 'H3TW9A', samePhone.name, samePhone.phone ?? '00990017002', 95, [
      item('t-oversize', 'c-oceano', 'G'),
      item('t-normal', 'c-oceano', '8', true, 'Theo'),
    ]),
    request('rq-3', 'R4XC7N', `${first} Vieira ${rest.at(-1)}`, '00990017003', 60 * 26, [item('t-normal', 'c-areia', 'GG')]),
  ];
}
