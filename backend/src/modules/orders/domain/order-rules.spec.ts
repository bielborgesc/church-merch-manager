import { describe, expect, it } from 'vitest';
import { DomainError, ValidationError } from '../../../shared/domain/domain-error.js';
import type { Batch, Campaign } from '../../campaign/domain/campaign.js';
import {
  assertDeliverable,
  assertItemChangeable,
  assertNotFuture,
  assertPaymentAllowed,
  assertVoidAllowed,
  chooseBatch,
  priceItems,
} from './order-rules.js';

const batch = (id: string, startsOn: string, endsOn: string, normalPrice: number): Batch => ({
  id,
  number: Number(id.slice(-1)),
  startsOn,
  endsOn,
  prices: [
    { garmentTypeId: 't-normal', amountCents: normalPrice },
    { garmentTypeId: 't-dress', amountCents: 7500 },
  ],
  installments: [{ number: 1, dueOn: '2027-06-10', amountCents: null }],
});

const campaign: Campaign = {
  id: 'c',
  name: 'Camisetas 2027',
  year: 2027,
  branding: { organizationName: 'Juventude Exemplo', congregation: '', logoFileName: null, pdfTitle: 'Pedido' },
  pix: null,
  chargeMessageTemplate: '{valor}',
  selfOrder: { enabled: false, slug: 'juventude-exemplo', whatsAppPhone: null },
  confirmationMessageTemplate: 'Confirmado: {valor}',
  garmentTypes: [
    { id: 't-normal', name: 'Normal', allowsKids: true, active: true },
    { id: 't-dress', name: 'Vestido', allowsKids: false, active: true },
    { id: 't-old', name: 'Antigo', allowsKids: false, active: false },
  ],
  colors: [{ id: 'c-sand', name: 'Areia', hex: '#C8B48E', active: true }],
  adultSizes: ['P', 'M'],
  kidsSizes: ['4'],
  batches: [batch('b-1', '2027-04-01', '2027-04-30', 4500), batch('b-2', '2027-05-01', '2027-05-31', 5000)],
};

function codeOf(action: () => unknown): string | undefined {
  try {
    action();
    return undefined;
  } catch (error) {
    return error instanceof DomainError ? error.code : 'not a domain error';
  }
}

describe('chooseBatch (RN-03)', () => {
  it('uses the current batch by default', () => {
    expect(chooseBatch(campaign, null, 'secretary', '2027-04-15').id).toBe('b-1');
  });

  it('answers NO_CURRENT_BATCH between periods', () => {
    expect(codeOf(() => chooseBatch(campaign, null, 'secretary', '2027-07-01'))).toBe('NO_CURRENT_BATCH');
  });

  it('lets only the admin pick another batch', () => {
    expect(codeOf(() => chooseBatch(campaign, 'b-2', 'secretary', '2027-04-15'))).toBe('FORBIDDEN');
    expect(chooseBatch(campaign, 'b-2', 'admin', '2027-04-15').id).toBe('b-2');
    expect(chooseBatch(campaign, 'b-1', 'secretary', '2027-04-15').id).toBe('b-1');
  });

  it('refuses an unknown batch', () => {
    expect(codeOf(() => chooseBatch(campaign, 'b-9', 'admin', '2027-04-15'))).toBe('VALIDATION_ERROR');
  });
});

describe('priceItems (RN-09)', () => {
  const item = { garmentTypeId: 't-normal', colorId: 'c-sand', size: 'M', kids: false, forWhom: null };

  it('copies the price of the type in the chosen batch', () => {
    expect(priceItems([item], campaign, campaign.batches[1]!)[0]!.amountCents).toBe(5000);
  });

  it('refuses inactive types, unknown sizes and kids sizes for a dress', () => {
    const attempt = () =>
      priceItems(
        [
          { ...item, garmentTypeId: 't-old' },
          { ...item, size: 'GG' },
          { ...item, garmentTypeId: 't-dress', kids: true, size: '4' },
          { ...item, kids: true, size: '4' },
        ],
        campaign,
        campaign.batches[0]!,
      );
    expect(attempt).toThrow(ValidationError);
    try {
      attempt();
    } catch (error) {
      expect(Object.keys((error as ValidationError).fields)).toEqual(['items.0', 'items.1', 'items.2']);
      expect((error as ValidationError).fields['items.2']).toBe('Vestido não tem tamanho infantil.');
    }
  });

  it('needs between 1 and 30 items', () => {
    expect(codeOf(() => priceItems([], campaign, campaign.batches[0]!))).toBe('VALIDATION_ERROR');
    expect(codeOf(() => priceItems(Array(31).fill(item), campaign, campaign.batches[0]!))).toBe('VALIDATION_ERROR');
    expect(priceItems(Array(30).fill(item), campaign, campaign.batches[0]!)).toHaveLength(30);
  });
});

describe('item and money rules', () => {
  it('changes only active items that were not delivered (RN-12)', () => {
    expect(codeOf(() => assertItemChangeable({ status: 'cancelled', delivered: false }))).toBe('ITEM_NOT_ACTIVE');
    expect(codeOf(() => assertItemChangeable({ status: 'active', delivered: true }))).toBe('ITEM_DELIVERED');
    expect(codeOf(() => assertItemChangeable({ status: 'active', delivered: false }))).toBeUndefined();
  });

  it('refunds at most what was paid (RN-16)', () => {
    expect(codeOf(() => assertPaymentAllowed(-4500, 4500))).toBeUndefined();
    expect(codeOf(() => assertPaymentAllowed(-4501, 4500))).toBe('REFUND_EXCEEDS_PAID');
    expect(codeOf(() => assertPaymentAllowed(10_000, 0))).toBeUndefined();
  });

  it('voids once, and never leaves more refunded than paid', () => {
    expect(codeOf(() => assertVoidAllowed({ amountCents: 4500, voided: true }, 4500))).toBe('ALREADY_VOIDED');
    expect(codeOf(() => assertVoidAllowed({ amountCents: 4500, voided: false }, 3500))).toBe('REFUND_EXCEEDS_PAID');
    expect(codeOf(() => assertVoidAllowed({ amountCents: -1000, voided: false }, 3500))).toBeUndefined();
  });

  it('refuses dates in the future, today included as allowed', () => {
    expect(codeOf(() => assertNotFuture('2027-04-10', '2027-04-10', 'paidOn'))).toBeUndefined();
    expect(codeOf(() => assertNotFuture('2027-04-11', '2027-04-10', 'paidOn'))).toBe('VALIDATION_ERROR');
  });
});

describe('assertDeliverable (RN-25)', () => {
  const items = [
    { id: 'i-1', status: 'active' as const, delivered: false },
    { id: 'i-2', status: 'active' as const, delivered: true },
    { id: 'i-3', status: 'cancelled' as const, delivered: false },
  ];

  it('accepts pending active items', () => {
    expect(codeOf(() => assertDeliverable(['i-1'], items))).toBeUndefined();
  });

  it('names the problem', () => {
    expect(codeOf(() => assertDeliverable(['i-9'], items))).toBe('ITEM_FROM_OTHER_ORDER');
    expect(codeOf(() => assertDeliverable(['i-3'], items))).toBe('ITEM_NOT_ACTIVE');
    expect(codeOf(() => assertDeliverable(['i-1', 'i-2'], items))).toBe('ALREADY_DELIVERED');
  });
});
