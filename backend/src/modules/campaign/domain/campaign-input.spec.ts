import { describe, expect, it } from 'vitest';
import type { Batch, Campaign } from './campaign.js';
import { currentBatchOf } from './campaign.js';
import { findBatchOverlap, findRemovedInUse, reviewCampaignInput, type CampaignInput, type CampaignUsage } from './campaign-input.js';

const batch = (overrides: Partial<Batch> = {}): Batch => ({
  id: 'b-1',
  number: 1,
  startsOn: '2027-04-01',
  endsOn: '2027-04-30',
  prices: [{ garmentTypeId: 't-1', amountCents: 4500 }],
  installments: [{ number: 1, dueOn: '2027-05-10', amountCents: null }],
  ...overrides,
});

const current: Campaign = {
  id: 'c',
  name: 'Camisetas 2027',
  year: 2027,
  branding: { organizationName: 'Juventude Exemplo', congregation: '', logoFileName: null, pdfTitle: 'Pedido' },
  pix: null,
  chargeMessageTemplate: 'Falta {valor}',
  selfOrder: { enabled: false, slug: 'juventude-exemplo', whatsAppPhone: null },
  confirmationMessageTemplate: 'Confirmado: {valor}',
  garmentTypes: [{ id: 't-1', name: 'Normal', allowsKids: true, active: true }],
  colors: [{ id: 'c-1', name: 'Areia', hex: '#C8B48E', active: true }],
  adultSizes: ['P', 'M'],
  kidsSizes: ['2'],
  batches: [batch()],
};

const input = (overrides: Partial<CampaignInput> = {}): CampaignInput => ({
  name: current.name,
  year: current.year,
  branding: { organizationName: 'Juventude Exemplo', congregation: '', pdfTitle: 'Pedido' },
  pix: null,
  chargeMessageTemplate: current.chargeMessageTemplate,
  selfOrder: current.selfOrder,
  confirmationMessageTemplate: current.confirmationMessageTemplate,
  garmentTypes: current.garmentTypes,
  colors: current.colors,
  adultSizes: current.adultSizes,
  kidsSizes: current.kidsSizes,
  batches: current.batches,
  ...overrides,
});

const noUsage: CampaignUsage = {
  garmentTypeIds: new Set(),
  colorIds: new Set(),
  adultSizes: new Set(),
  kidsSizes: new Set(),
  batchIds: new Set(),
};

describe('reviewCampaignInput', () => {
  it('accepts the current settings unchanged', () => {
    expect(reviewCampaignInput(input(), current).fields).toEqual({});
  });

  it('normalizes the Pix key and reports a key that does not fit its type', () => {
    const valid = reviewCampaignInput(
      input({ pix: { keyType: 'email', key: 'PIX@Exemplo.org', holder: 'Tesouraria Exemplo', bank: null } }),
      current,
    );
    expect(valid.input.pix?.key).toBe('pix@exemplo.org');

    const invalid = reviewCampaignInput(input({ pix: { keyType: 'cpf', key: '123', holder: 'Tesouraria', bank: null } }), current);
    expect(invalid.fields['pix.key']).toBe('CPF inválido. Confira os 11 números.');
  });

  it('requires {valor} in the charge message', () => {
    expect(reviewCampaignInput(input({ chargeMessageTemplate: 'Olá!' }), current).fields['chargeMessageTemplate']).toBeDefined();
  });

  it('requires {valor} in the confirmation message', () => {
    expect(reviewCampaignInput(input({ confirmationMessageTemplate: 'Confirmado!' }), current).fields).toEqual({
      confirmationMessageTemplate: 'A mensagem precisa ter {valor}.',
    });
  });

  it('accepts slugs of 3 to 40 lowercase letters, digits and inner hyphens', () => {
    for (const slug of ['abc', 'juventude-2027', 'a'.repeat(40)]) {
      expect(reviewCampaignInput(input({ selfOrder: { ...current.selfOrder, slug } }), current).fields).toEqual({});
    }
    for (const slug of ['ab', 'a'.repeat(41), '-abc', 'abc-', 'Abc', 'açaí', 'a b c', 'a_b']) {
      const { fields } = reviewCampaignInput(input({ selfOrder: { ...current.selfOrder, slug } }), current);
      expect(fields['selfOrder.slug'], slug).toBeDefined();
    }
  });

  it('turns the page on only with a valid WhatsApp to receive the orders', () => {
    const on = (whatsAppPhone: string | null) =>
      reviewCampaignInput(input({ selfOrder: { enabled: true, slug: 'abc', whatsAppPhone } }), current);
    expect(on(null).fields['selfOrder.whatsAppPhone']).toBe('Informe o WhatsApp que recebe os pedidos.');
    expect(on('123').fields['selfOrder.whatsAppPhone']).toBe('WhatsApp com DDD: 10 ou 11 números.');
    expect(on('(00) 99000-1234').input.selfOrder.whatsAppPhone).toBe('00990001234');
    expect(on('(00) 99000-1234').fields).toEqual({});
  });

  it('requires a price for every active type, but not for inactive ones', () => {
    const types = [...current.garmentTypes, { id: 'new-t-1', name: 'Vestido', allowsKids: false, active: true }];
    expect(reviewCampaignInput(input({ garmentTypes: types }), current).fields['batches.0.prices']).toBe(
      'Lote 1: confira o preço de Vestido.',
    );

    const inactive = [...current.garmentTypes, { id: 'new-t-1', name: 'Vestido', allowsKids: false, active: false }];
    expect(reviewCampaignInput(input({ garmentTypes: inactive }), current).fields).toEqual({});
  });

  it('refuses 0 or more than 6 installments and a period that ends before it starts', () => {
    const many = Array.from({ length: 7 }, (_, index) => ({ number: index + 1, dueOn: '2027-05-10', amountCents: null }));
    const fields = reviewCampaignInput(
      input({ batches: [batch({ installments: many, startsOn: '2027-05-01', endsOn: '2027-04-01' })] }),
      current,
    ).fields;
    expect(fields['batches.0.installments']).toBe('Lote 1: de 1 a 6 parcelas.');
    expect(fields['batches.0.endsOn']).toBeDefined();
    expect(reviewCampaignInput(input({ batches: [batch({ installments: [] })] }), current).fields['batches.0.installments']).toBeDefined();
  });

  it('numbers the installments by their position', () => {
    const installments = [
      { number: 5, dueOn: '2027-05-10', amountCents: 1000 },
      { number: 9, dueOn: '2027-06-10', amountCents: null },
    ];
    const reviewed = reviewCampaignInput(input({ batches: [batch({ installments })] }), current).input;
    expect(reviewed.batches[0]!.installments.map((row) => row.number)).toEqual([1, 2]);
    expect(reviewed.batches[0]!.installments[0]!.amountCents).toBe(1000);
  });

  it('refuses ids that are neither existing nor temporary, and repeated sizes', () => {
    const fields = reviewCampaignInput(
      input({ colors: [{ id: 'other-campaign', name: 'X', hex: '#000000', active: true }], adultSizes: ['P', 'P'] }),
      current,
    ).fields;
    expect(fields['colors.0.id']).toBeDefined();
    expect(fields['adultSizes']).toBeDefined();
  });
});

describe('findBatchOverlap', () => {
  it('finds two periods that share a day', () => {
    const overlap = findBatchOverlap([batch(), batch({ id: 'b-2', number: 2, startsOn: '2027-04-30', endsOn: '2027-05-30' })]);
    expect(overlap?.map((row) => row.number)).toEqual([1, 2]);
  });

  it('accepts back-to-back periods', () => {
    expect(findBatchOverlap([batch(), batch({ id: 'b-2', number: 2, startsOn: '2027-05-01', endsOn: '2027-05-30' })])).toBeNull();
  });
});

describe('findRemovedInUse', () => {
  it('lists types, colors, sizes and batches removed although used', () => {
    const usage: CampaignUsage = {
      garmentTypeIds: new Set(['t-1']),
      colorIds: new Set(['c-1']),
      adultSizes: new Set(['M']),
      kidsSizes: new Set(['2']),
      batchIds: new Set(['b-1']),
    };
    const removed = findRemovedInUse(
      current,
      input({ garmentTypes: [], colors: [], adultSizes: ['P'], kidsSizes: [], batches: [] }),
      usage,
    );
    expect(removed.map((item) => item.id)).toEqual(['t-1', 'c-1', 'b-1', 'M', '2']);
  });

  it('allows removing what nobody used', () => {
    expect(findRemovedInUse(current, input({ garmentTypes: [], colors: [], batches: [] }), noUsage)).toEqual([]);
  });
});

describe('currentBatchOf', () => {
  it('picks the batch whose period contains today, edges included', () => {
    expect(currentBatchOf(current.batches, '2027-04-01')?.id).toBe('b-1');
    expect(currentBatchOf(current.batches, '2027-04-30')?.id).toBe('b-1');
    expect(currentBatchOf(current.batches, '2027-05-01')).toBeNull();
  });
});
