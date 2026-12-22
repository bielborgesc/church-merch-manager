import { z } from 'zod';
import { collapseSpaces } from '../../../shared/domain/text.js';
import { isoDate } from '../../../shared/http/schemas.js';
import { PIX_KEY_TYPES } from '../domain/pix-key.js';

const MIN_YEAR = 2020;
const MAX_YEAR = 2100;
const MAX_PRICE_CENTS = 10_000_000;
const MAX_SIZES = 30;

const text = (min: number, max: number, message: string) =>
  z.string({ error: message }).transform(collapseSpaces).pipe(z.string().min(min, message).max(max, message));

const id = z.string().min(1).max(64);
const TOO_HIGH = 'Valor alto demais: até R$ 100.000,00.';
const positiveCents = (message: string) =>
  z.number({ error: message }).int(message).positive(message).max(MAX_PRICE_CENTS, TOO_HIGH);
const size = z.string().transform(collapseSpaces).pipe(z.string().min(1, 'Tamanho vazio.').max(10, 'Tamanho com até 10 caracteres.'));

const installment = z.object({
  // The domain numbers installments by position; the received number is ignored.
  number: z.number().int().optional().transform(() => 0),
  dueOn: isoDate('Escolha o vencimento da parcela.'),
  amountCents: positiveCents('Valor da parcela precisa ser maior que zero.').nullish().transform((value) => value ?? null),
});

const batch = z.object({
  id,
  number: z.number({ error: 'Número do lote inválido.' }).int().min(1).max(99),
  startsOn: isoDate('Escolha a data de início do lote.'),
  endsOn: isoDate('Escolha o prazo do lote.'),
  prices: z
    .array(z.object({ garmentTypeId: id, amountCents: positiveCents('O preço precisa ser maior que zero.') }))
    .max(50),
  installments: z.array(installment).max(12),
});

const pix = z.object({
  keyType: z.enum(PIX_KEY_TYPES, { error: 'Escolha o tipo da chave Pix.' }),
  key: z.string().max(100, 'Chave Pix longa demais.'),
  holder: text(1, 80, 'Diga em nome de quem está a chave (até 80 caracteres).'),
  bank: z
    .string()
    .max(60, 'Banco com até 60 caracteres.')
    .nullish()
    .transform((value) => (value?.trim() ? collapseSpaces(value) : null)),
});

/** Shape of PUT /campaigns/current. Cross-field rules live in the domain. */
export const campaignSchema = z.object({
  name: text(1, 80, 'Dê um nome para o evento (até 80 caracteres).'),
  year: z.number({ error: 'Ano inválido.' }).int().min(MIN_YEAR, `Ano entre ${MIN_YEAR} e ${MAX_YEAR}.`).max(MAX_YEAR, `Ano entre ${MIN_YEAR} e ${MAX_YEAR}.`),
  branding: z.object({
    organizationName: text(1, 60, 'Diga o nome do grupo (até 60 caracteres).'),
    congregation: z
      .string()
      .max(80, 'Congregação com até 80 caracteres.')
      .default('')
      .transform(collapseSpaces),
    pdfTitle: text(1, 80, 'Dê um título para o PDF (até 80 caracteres).'),
  }),
  pix: pix.nullable(),
  chargeMessageTemplate: z
    .string({ error: 'Escreva a mensagem de cobrança.' })
    .trim()
    .min(1, 'Escreva a mensagem de cobrança.')
    .max(1000, 'A mensagem pode ter até 1000 caracteres.'),
  selfOrder: z.object({
    enabled: z.boolean({ error: 'Diga se a página de pedido fica ligada.' }),
    // The format is a business rule (domain); here only the size of what arrives.
    slug: z.string({ error: 'Escolha o endereço da página.' }).trim().max(100, 'De 3 a 40 letras minúsculas, números ou hífens.'),
    whatsAppPhone: z.string().max(30, 'WhatsApp com DDD: 10 ou 11 números.').nullable(),
  }),
  confirmationMessageTemplate: z
    .string({ error: 'Escreva a mensagem de confirmação.' })
    .trim()
    .min(1, 'Escreva a mensagem de confirmação.')
    .max(1000, 'A mensagem pode ter até 1000 caracteres.'),
  garmentTypes: z
    .array(z.object({ id, name: text(1, 40, 'Todo modelo precisa de nome (até 40 caracteres).'), allowsKids: z.boolean(), active: z.boolean() }))
    .max(30),
  colors: z
    .array(
      z.object({
        id,
        name: text(1, 30, 'Toda cor precisa de nome (até 30 caracteres).'),
        hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor de amostra inválida.').transform((value) => value.toUpperCase()),
        active: z.boolean(),
      }),
    )
    .max(50),
  adultSizes: z.array(size).min(1, 'Informe pelo menos um tamanho adulto.').max(MAX_SIZES),
  kidsSizes: z.array(size).max(MAX_SIZES),
  batches: z.array(batch).max(20),
});

export type CampaignBody = z.infer<typeof campaignSchema>;
