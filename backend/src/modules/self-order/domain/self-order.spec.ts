import { describe, expect, it } from 'vitest';
import type { Batch, Campaign } from '../../campaign/domain/campaign.js';
import { reviewSelfOrder, selfOrderStatus } from './self-order.js';

const batch = (overrides: Partial<Batch> = {}): Batch => ({
  id: 'b-1',
  number: 1,
  startsOn: '2027-04-01',
  endsOn: '2027-04-30',
  prices: [{ garmentTypeId: 't-1', amountCents: 4500 }],
  installments: [{ number: 1, dueOn: '2027-05-10', amountCents: null }],
  ...overrides,
});

const campaign = (overrides: Partial<Campaign> = {}): Campaign => ({
  id: 'c',
  name: 'Camisetas 2027',
  year: 2027,
  branding: { organizationName: 'Juventude Exemplo', congregation: '', logoFileName: null, pdfTitle: 'Pedido' },
  pix: null,
  chargeMessageTemplate: 'Falta {valor}',
  selfOrder: { enabled: true, slug: 'juventude-exemplo', whatsAppPhone: '00990001234' },
  confirmationMessageTemplate: 'Confirmado: {valor}',
  garmentTypes: [{ id: 't-1', name: 'Normal', allowsKids: true, active: true }],
  colors: [{ id: 'c-1', name: 'Areia', hex: '#C8B48E', active: true }],
  adultSizes: ['P', 'M'],
  kidsSizes: ['4'],
  batches: [batch()],
  ...overrides,
});

const item = { garmentTypeId: 't-1', colorId: 'c-1', size: 'M', kids: false, forWhom: null };
const MAX_ITEMS = 3;
const send = (overrides: Record<string, unknown> = {}) =>
  reviewSelfOrder({ name: ' Ana   Souza ', phone: '(00) 99876-5432', consent: true, items: [item], ...overrides }, campaign(), batch(), MAX_ITEMS);

describe('selfOrderStatus', () => {
  it('is open with the page on and a batch open today', () => {
    expect(selfOrderStatus(campaign(), '2027-04-10')).toEqual({ status: 'open', batch: batch() });
  });

  it('is closed with the page on but no batch today, and disabled with the page off', () => {
    expect(selfOrderStatus(campaign(), '2027-05-01').status).toBe('closed');
    const off = campaign({ selfOrder: { enabled: false, slug: 'x-y-z', whatsAppPhone: null } });
    expect(selfOrderStatus(off, '2027-04-10')).toEqual({ status: 'disabled', batch: null });
  });
});

describe('reviewSelfOrder', () => {
  it('cleans name and phone and copies the batch price into each item', () => {
    expect(send()).toEqual({ name: 'Ana Souza', phone: '00998765432', items: [{ ...item, amountCents: 4500 }] });
  });

  it('requires name, a phone with area code and the consent', () => {
    expect(() => send({ name: 'Al', phone: '9876-5432', consent: false })).toThrow(
      expect.objectContaining({
        fields: {
          name: 'Escreva seu nome completo.',
          phone: 'Precisa ter DDD e 10 ou 11 números.',
          consent: 'Marque para enviar o pedido.',
        },
      }),
    );
  });

  it('takes from 1 to maxItems items, with the catalog rules', () => {
    expect(() => send({ items: [] })).toThrow(expect.objectContaining({ fields: { items: `Escolha de 1 a ${MAX_ITEMS} peças.` } }));
    expect(() => send({ items: [item, item, item, item] })).toThrow(expect.objectContaining({ fields: { items: `Escolha de 1 a ${MAX_ITEMS} peças.` } }));
    expect(send({ items: [item, item, item] }).items).toHaveLength(MAX_ITEMS);
    expect(() => send({ items: [{ ...item, size: 'GG' }] })).toThrow(
      expect.objectContaining({ fields: { 'items.0': 'Alguma peça tem modelo, cor ou tamanho que não existe.' } }),
    );
  });
});
