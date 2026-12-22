import { z } from 'zod';
import { isoDate, optionalNote, uuid } from '../../../shared/http/schemas.js';
import { MAX_FOR_WHOM_LENGTH } from '../domain/order-rules.js';
import { PAYMENT_METHODS } from '../domain/order.js';

const MAX_NOTE = 140;
const MAX_ORDER_NOTE = 500;
const MAX_PICKED_UP_BY = 60;
const MAX_DELIVERY_ITEMS = 100;
/** No order reaches R$ 1 million; anything above is a typo. */
const MAX_PAYMENT_CENTS = 100_000_000;

const flag = z
  .enum(['true', 'false'])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === 'true'));

export const listQuery = z.object({
  batchId: uuid().optional(),
  search: z.string().max(100).optional(),
  status: z.enum(['unpaid', 'partial', 'paid', 'owing']).optional(),
  hasPromise: flag,
  pendingDelivery: flag,
  includeCancelled: flag,
  sort: z.enum(['name', 'collection']).optional(),
});

export const newItem = z.object({
  // Ids come from the catalog; the domain says which ones are valid.
  garmentTypeId: z.string().max(64),
  colorId: z.string().max(64),
  size: z.string().max(10),
  kids: z.boolean(),
  forWhom: optionalNote(MAX_FOR_WHOM_LENGTH, `"Para quem" pode ter até ${MAX_FOR_WHOM_LENGTH} caracteres.`),
});

const items = z.array(newItem, { error: 'Escolha de 1 a 30 peças.' }).max(100, 'Escolha de 1 a 30 peças.');

export const placeOrderBody = z.object({
  personId: uuid('Escolha a pessoa.'),
  batchId: uuid('Lote não encontrado.').nullish().transform((value) => value ?? null),
  note: optionalNote(MAX_ORDER_NOTE),
  items,
});

export const addItemsBody = z.object({ items });

export const reasonBody = z.object({ reason: optionalNote(MAX_NOTE) });

export const transferBody = z.object({ personId: uuid('Escolha a pessoa.') });

export const promiseBody = z.object({
  dueOn: isoDate('Escolha a data.'),
  note: optionalNote(MAX_NOTE),
});

export const paymentBody = z.object({
  amountCents: z
    .number({ error: 'Digite um valor.' })
    .int('Digite um valor em centavos.')
    .refine((value) => value !== 0, 'Digite um valor.')
    .refine((value) => Math.abs(value) <= MAX_PAYMENT_CENTS, 'Valor alto demais. Confira.'),
  paidOn: isoDate('Escolha a data do pagamento.'),
  method: z.enum(PAYMENT_METHODS, { error: 'Escolha a forma de pagamento.' }),
  note: optionalNote(MAX_NOTE),
});

export const deliveryBody = z.object({
  itemIds: z.array(uuid('Peça não encontrada.')).min(1, 'Escolha as peças.').max(MAX_DELIVERY_ITEMS),
  pickedUpBy: z
    .string({ error: 'Diga quem retirou.' })
    .trim()
    .min(1, 'Diga quem retirou.')
    .max(MAX_PICKED_UP_BY, `Use até ${MAX_PICKED_UP_BY} caracteres.`)
    .transform((value) => value.replace(/\s+/g, ' ')),
});
