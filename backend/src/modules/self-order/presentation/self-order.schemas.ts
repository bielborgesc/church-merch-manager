import { z } from 'zod';
import { optionalNote, uuid } from '../../../shared/http/schemas.js';
import { newItem } from '../../orders/presentation/order.schemas.js';
import { MAX_NAME_LENGTH } from '../../people/domain/person.js';

const MAX_REASON = 140;
/** Generous caps on what arrives; the domain applies the real rules and messages. */
const MAX_TEXT = 200;
const MAX_PHONE = 30;
const MAX_ITEMS_RECEIVED = 100;
const MAX_TOKEN = 2048;

export const selfOrderBody = z.object({
  name: z.string({ error: 'Escreva seu nome completo.' }).max(MAX_TEXT, `Use no máximo ${MAX_NAME_LENGTH} caracteres.`),
  phone: z.string({ error: 'Precisa ter DDD e 10 ou 11 números.' }).max(MAX_PHONE, 'Precisa ter DDD e 10 ou 11 números.'),
  items: z.array(newItem, { error: 'Escolha as peças.' }).max(MAX_ITEMS_RECEIVED, 'Peças demais.'),
  consent: z.boolean({ error: 'Marque para enviar o pedido.' }),
  website: z.string().max(MAX_TEXT).optional().default(''),
  antiBotToken: z.string().max(MAX_TOKEN).nullish().transform((value) => value ?? null),
});

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

export const requestsQuery = z.object({
  status: z.enum(['pending', 'confirmed', 'declined']).optional().default('pending'),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).optional().default(DEFAULT_PAGE_SIZE),
  // The cursor is the id of the last request already shown.
  cursor: uuid('Página inválida.').optional(),
});

export const confirmBody = z.object({
  personId: uuid('Pessoa não encontrada.').nullable(),
});

export const declineBody = z.object({ reason: optionalNote(MAX_REASON) });
