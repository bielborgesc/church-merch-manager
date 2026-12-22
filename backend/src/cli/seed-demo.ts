import type { INestApplicationContext } from '@nestjs/common';
import { z } from 'zod';
import { ManageUsersUseCase } from '../modules/auth/application/manage-users.use-case.js';
import { UserRepository } from '../modules/auth/application/ports/user-repository.js';
import type { Role } from '../modules/auth/domain/role.js';
import type { User } from '../modules/auth/domain/user.js';
import { EnsureCampaignUseCase } from '../modules/campaign/application/ensure-campaign.use-case.js';
import { SaveCampaignUseCase } from '../modules/campaign/application/save-campaign.use-case.js';
import type { Campaign } from '../modules/campaign/domain/campaign.js';
import { DEFAULT_CHARGE_TEMPLATE, DEFAULT_CONFIRMATION_TEMPLATE } from '../modules/campaign/domain/initial-campaign.js';
import { DeliveriesUseCase } from '../modules/orders/application/deliveries.use-case.js';
import { PaymentsUseCase } from '../modules/orders/application/payments.use-case.js';
import { PlaceOrderUseCase } from '../modules/orders/application/place-order.use-case.js';
import { PromiseUseCase } from '../modules/orders/application/promise.use-case.js';
import type { NewItem } from '../modules/orders/domain/order-rules.js';
import { PeopleUseCases } from '../modules/people/application/people.use-cases.js';
import { PublicSelfOrderUseCases } from '../modules/self-order/application/public-self-order.use-cases.js';
import { SummaryUseCases } from '../modules/summary/application/summary.use-cases.js';
import type { IsoDate } from '../shared/domain/calendar.js';
import { PrismaService } from '../shared/prisma/prisma.service.js';
import { Clock } from '../shared/time/clock.js';
import { runCommand } from './run-command.js';

// Demo data only: every name, phone, e-mail and Pix key is invented (RN-33). Phones
// use the area code 00, which does not exist.

const DEMO_USERS: { name: string; email: string; role: Role }[] = [
  { name: 'Daniel Prado', email: 'admin@exemplo.org', role: 'admin' },
  { name: 'Marta Ribeiro', email: 'secretaria@exemplo.org', role: 'secretary' },
  { name: 'Jonas Freitas', email: 'tesouraria@exemplo.org', role: 'treasurer' },
  { name: 'Paulo Mendes', email: 'entrega@exemplo.org', role: 'coordinator' },
  { name: 'Lia Campos', email: 'leitura@exemplo.org', role: 'viewer' },
];

const FIRST_NAMES = ['Ana Beatriz', 'Bruno', 'Camila', 'Davi', 'Eduarda', 'Felipe', 'Gabriela', 'Henrique', 'Isabela', 'João Pedro', 'Larissa', 'Mateus', 'Natália', 'Otávio', 'Priscila', 'Rafael', 'Sara', 'Thiago', 'Vitória', 'Yasmin', 'Alice', 'Caio', 'Débora', 'Elias', 'Fernanda', 'Gustavo', 'Helena', 'Igor', 'Júlia', 'Lucas'];
const LAST_NAMES = ['Lima', 'Carvalho', 'Souza', 'Almeida', 'Rocha', 'Teixeira', 'Martins', 'Barbosa', 'Pereira', 'Moreira', 'Nunes', 'Cardoso'];
const KID_NAMES = ['Lucas', 'Manu', 'Theo', 'Laura', 'Benício', 'Cecília'];
const PEOPLE_COUNT = 30;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  SEED_DEMO_PASSWORD: z.string().min(10, 'SEED_DEMO_PASSWORD must have 10+ characters (the demo users log in with it)'),
});

/** Same numbers on every run. */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

function addDays(date: IsoDate, days: number): IsoDate {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function minDate(a: IsoDate, b: IsoDate): IsoDate {
  return a < b ? a : b;
}

async function demoUsers(app: INestApplicationContext, password: string): Promise<Record<Role, User>> {
  const users = app.get(UserRepository);
  const manage = app.get(ManageUsersUseCase);
  const result: Partial<Record<Role, User>> = {};
  for (const demo of DEMO_USERS) {
    const existing = await users.findByEmailWithPassword(demo.email);
    result[demo.role] = existing ?? (await manage.create({ ...demo, password }));
  }
  return result as Record<Role, User>;
}

async function demoCampaign(app: INestApplicationContext, today: IsoDate): Promise<Campaign> {
  await app.get(EnsureCampaignUseCase).execute();
  const prices = (normal: number, oversize: number, dress: number) => [
    { garmentTypeId: 'new-t-normal', amountCents: normal },
    { garmentTypeId: 'new-t-oversize', amountCents: oversize },
    { garmentTypeId: 'new-t-dress', amountCents: dress },
  ];
  const installments = (...dates: IsoDate[]) => dates.map((dueOn, index) => ({ number: index + 1, dueOn, amountCents: null }));
  return app.get(SaveCampaignUseCase).execute({
    name: `Camisetas ${today.slice(0, 4)}`,
    year: Number(today.slice(0, 4)),
    branding: { organizationName: 'Juventude Exemplo', congregation: 'Congregação Central', pdfTitle: 'Pedido e pagamento de camisetas' },
    pix: { keyType: 'email', key: 'pix@exemplo.org', holder: 'Tesouraria Exemplo', bank: null },
    chargeMessageTemplate: DEFAULT_CHARGE_TEMPLATE,
    selfOrder: { enabled: true, slug: 'juventude-exemplo', whatsAppPhone: '00990001234' },
    confirmationMessageTemplate: DEFAULT_CONFIRMATION_TEMPLATE,
    garmentTypes: [
      { id: 'new-t-normal', name: 'Normal', allowsKids: true, active: true },
      { id: 'new-t-oversize', name: 'Oversize', allowsKids: true, active: true },
      { id: 'new-t-dress', name: 'Vestido', allowsKids: false, active: true },
    ],
    colors: [
      { id: 'new-c-sand', name: 'Areia', hex: '#C8B48E', active: true },
      { id: 'new-c-ocean', name: 'Oceano', hex: '#3F7FB5', active: true },
    ],
    adultSizes: ['PP', 'P', 'M', 'G', 'GG', 'EG', 'EXG', 'G2', 'G3'],
    kidsSizes: ['1', '2', '4', '6', '8', '10', '12', '14', '16'],
    batches: [
      {
        id: 'new-b-1',
        number: 1,
        startsOn: addDays(today, -80),
        endsOn: addDays(today, -45),
        prices: prices(4500, 5000, 7500),
        installments: installments(addDays(today, -30), addDays(today, 6)),
      },
      {
        id: 'new-b-2',
        number: 2,
        startsOn: addDays(today, -44),
        endsOn: addDays(today, 15),
        prices: prices(5000, 5500, 8000),
        installments: installments(addDays(today, 25)),
      },
    ],
  });
}

/**
 * npm run seed:demo — fills the database with invented data to try the app. Refuses
 * in production and on a database that already has orders.
 */
await runCommand(async (app) => {
  const env = envSchema.safeParse(process.env);
  if (!env.success) throw new Error(env.error.issues.map((issue) => issue.message).join('; '));
  if (env.data.NODE_ENV === 'production') throw new Error('The demo seed never runs in production.');
  if ((await app.get(PrismaService).order.count()) > 0) throw new Error('The database already has orders; the demo seed only fills an empty one.');

  const today = app.get(Clock).today();
  const users = await demoUsers(app, env.data.SEED_DEMO_PASSWORD);
  const campaign = await demoCampaign(app, today);
  const [type1, type2, dress] = campaign.garmentTypes.map((type) => type.id);
  const [sand, ocean] = campaign.colors.map((color) => color.id);
  const [batch1, batch2] = campaign.batches;
  const random = createRandom(42);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;

  const people = app.get(PeopleUseCases);
  const placeOrder = app.get(PlaceOrderUseCase);
  const payments = app.get(PaymentsUseCase);
  const deliveries = app.get(DeliveriesUseCase);
  const promises = app.get(PromiseUseCase);

  for (let index = 0; index < PEOPLE_COUNT; index++) {
    const name = `${FIRST_NAMES[index % FIRST_NAMES.length]} ${pick(LAST_NAMES)}`;
    const phone = random() < 0.8 ? `00${String(900000000 + Math.floor(random() * 99999999))}` : null;
    const person = await people.create({ name, phone, confirmDuplicate: true }, users.secretary);

    const batch = random() < 0.6 ? batch1! : batch2!;
    const items: NewItem[] = Array.from({ length: 1 + Math.floor(random() * 3) }, () => {
      const kids = random() < 0.2;
      return {
        garmentTypeId: kids ? pick([type1!, type2!]) : pick([type1!, type1!, type2!, dress!]),
        colorId: pick([sand!, ocean!]),
        size: kids ? pick(['4', '6', '8', '10']) : pick(['P', 'M', 'M', 'G', 'GG']),
        kids,
        forWhom: kids ? pick(KID_NAMES) : null,
      };
    });
    const { order } = await placeOrder.place({ personId: person.id, batchId: batch.id, note: null, items }, users.admin);
    const total = order.items.reduce((sum, item) => sum + item.amountCents, 0);
    const paidOn = minDate(addDays(batch.startsOn, 5 + Math.floor(random() * 20)), today);

    const roll = random();
    if (roll < 0.55) {
      await payments.register(order.id, { amountCents: total, paidOn, method: pick(['pix', 'pix', 'cash']), note: null }, users.treasurer);
      if (batch === batch1 && random() < 0.7) {
        await deliveries.deliver(order.id, order.items.map((item) => item.id), person.name, users.coordinator);
      }
    } else if (roll < 0.75) {
      await payments.register(order.id, { amountCents: Math.round(total / 2), paidOn, method: 'pix', note: null }, users.treasurer);
    } else if (roll < 0.9) {
      await promises.set(order.id, addDays(today, Math.floor(random() * 10)), 'Paga quando receber', users.treasurer);
    }
  }

  // Three orders from the public link waiting in "Para confirmar": a new person, one
  // with the phone of someone registered, and one with a similar name (RN-41).
  const similar = (await people.search(FIRST_NAMES[0]!))[0];
  const samePhone = (await people.search(FIRST_NAMES[1]!)).find((person) => person.phone);
  const selfOrder = app.get(PublicSelfOrderUseCases);
  const linkOrders = [
    { name: 'Bianca Quintela', phone: '00990017001', items: [{ garmentTypeId: type1!, colorId: sand!, size: 'M', kids: false, forWhom: null }] },
    {
      name: samePhone?.name ?? 'Rita Fontes',
      phone: samePhone?.phone ?? '00990017002',
      items: [
        { garmentTypeId: type2!, colorId: ocean!, size: 'G', kids: false, forWhom: null },
        { garmentTypeId: type1!, colorId: ocean!, size: '8', kids: true, forWhom: 'Theo' },
      ],
    },
    {
      // Same first and last name with a middle name added: the duplicate warning shows it.
      name: similar?.name.replace(/ (\S+)$/, ' Vieira $1') ?? 'Carla Menezes',
      phone: '00990017003',
      items: [{ garmentTypeId: dress!, colorId: sand!, size: 'P', kids: false, forWhom: null }],
    },
  ];
  for (const [index, order] of linkOrders.entries()) {
    // Documentation addresses (RFC 5737): never a real client.
    await selfOrder.submit(campaign.selfOrder.slug, { ...order, consent: true, website: '', antiBotToken: null }, `203.0.113.${index + 1}`);
  }

  const summary = await app.get(SummaryUseCases).summary(batch1!.id);
  const firstInstallment = summary.installments[0];
  if (firstInstallment && firstInstallment.amountCents > 0) {
    await app
      .get(SummaryUseCases)
      .register(batch1!.id, { amountCents: firstInstallment.amountCents, paidOn: addDays(today, -30), note: 'Transferência para o fornecedor' }, users.treasurer);
  }

  console.log(`Demo data created: ${PEOPLE_COUNT} people, ${linkOrders.length} orders from the link waiting at /p/${campaign.selfOrder.slug}. Log in as ${DEMO_USERS.map((user) => user.email).join(', ')} with SEED_DEMO_PASSWORD.`);
});
