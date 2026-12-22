import { describe, expect, it } from 'vitest';
import type { Installment } from '../../campaign/domain/campaign.js';
import { coverInstallments, installmentAmounts } from './installments.js';

const even = (count: number): Installment[] =>
  Array.from({ length: count }, (_, index) => ({ number: index + 1, dueOn: `2027-0${index + 5}-10`, amountCents: null }));

describe('installmentAmounts (RN-29)', () => {
  it('splits the batch total evenly, leftover cents in the last one', () => {
    expect(installmentAmounts(489000, even(2))).toEqual([244500, 244500]);
    expect(installmentAmounts(100, even(3))).toEqual([33, 33, 34]);
    expect(installmentAmounts(1, even(2))).toEqual([0, 1]);
  });

  it('keeps fixed amounts and splits the rest among the others', () => {
    const installments: Installment[] = [
      { number: 1, dueOn: '2027-05-10', amountCents: 100000 },
      { number: 2, dueOn: '2027-06-10', amountCents: null },
      { number: 3, dueOn: '2027-07-10', amountCents: null },
    ];
    expect(installmentAmounts(300001, installments)).toEqual([100000, 100000, 100001]);
  });

  it('never makes an even share negative when the fixed amounts pass the total', () => {
    const installments: Installment[] = [
      { number: 1, dueOn: '2027-05-10', amountCents: 500000 },
      { number: 2, dueOn: '2027-06-10', amountCents: null },
    ];
    expect(installmentAmounts(300000, installments)).toEqual([500000, 0]);
  });

  it('uses only fixed amounts when every installment has one', () => {
    const installments: Installment[] = [
      { number: 1, dueOn: '2027-05-10', amountCents: 1000 },
      { number: 2, dueOn: '2027-06-10', amountCents: 2000 },
    ];
    expect(installmentAmounts(999999, installments)).toEqual([1000, 2000]);
  });
});

describe('coverInstallments', () => {
  it('marks each installment by accumulated values', () => {
    const coverage = coverInstallments(even(2), { soldCents: 489000, paidCents: 342000, remittedCents: 244500 });
    expect(coverage).toEqual([
      { number: 1, dueOn: '2027-05-10', amountCents: 244500, status: 'remitted', missingCents: 0 },
      { number: 2, dueOn: '2027-06-10', amountCents: 244500, status: 'short', missingCents: 244500 },
    ]);
  });

  it('is ready when the money came in but was not passed on', () => {
    const [first, second] = coverInstallments(even(2), { soldCents: 10000, paidCents: 10000, remittedCents: 2000 });
    expect(first).toMatchObject({ status: 'ready', missingCents: 3000 });
    expect(second).toMatchObject({ status: 'ready', missingCents: 5000 });
  });

  it('is remitted at the exact limit and short one cent below', () => {
    expect(coverInstallments(even(1), { soldCents: 5000, paidCents: 4999, remittedCents: 0 })[0]!.status).toBe('short');
    expect(coverInstallments(even(1), { soldCents: 5000, paidCents: 5000, remittedCents: 4999 })[0]).toMatchObject({
      status: 'ready',
      missingCents: 1,
    });
    expect(coverInstallments(even(1), { soldCents: 5000, paidCents: 0, remittedCents: 5000 })[0]!.status).toBe('remitted');
  });

  it('caps the missing amount at the installment, even with remittances over the total', () => {
    const coverage = coverInstallments(even(2), { soldCents: 10000, paidCents: 0, remittedCents: 12000 });
    expect(coverage.map((row) => [row.status, row.missingCents])).toEqual([
      ['remitted', 0],
      ['remitted', 0],
    ]);
  });
});
