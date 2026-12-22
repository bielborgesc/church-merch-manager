import type { IsoDate } from '../../../shared/domain/calendar.js';
import type { Installment } from '../../campaign/domain/campaign.js';

/**
 * remitted: the remittances already cover it.
 * ready: the money collected covers it, but it was not passed on yet.
 * short: the money collected does not cover it yet.
 */
export type InstallmentStatus = 'remitted' | 'ready' | 'short';

export interface InstallmentCoverage {
  number: number;
  dueOn: IsoDate;
  amountCents: number;
  status: InstallmentStatus;
  /** What is still to be passed on for this installment, between 0 and its amount. */
  missingCents: number;
}

/**
 * RN-29: the amount of each installment. A fixed amount is kept as typed; the rest of
 * what the batch sold is split evenly among the installments without one, and the
 * leftover cents go to the last of them.
 */
export function installmentAmounts(soldCents: number, installments: readonly Installment[]): number[] {
  const fixedCents = installments.reduce((sum, installment) => sum + (installment.amountCents ?? 0), 0);
  const evenIndexes = installments.flatMap((installment, index) => (installment.amountCents === null ? [index] : []));
  const restCents = Math.max(soldCents - fixedCents, 0);
  const shareCents = evenIndexes.length > 0 ? Math.floor(restCents / evenIndexes.length) : 0;
  const lastEvenIndex = evenIndexes.at(-1);

  return installments.map((installment, index) => {
    if (installment.amountCents !== null) return installment.amountCents;
    if (index === lastEvenIndex) return restCents - shareCents * (evenIndexes.length - 1);
    return shareCents;
  });
}

/** Compares accumulated values: an installment is covered when everything up to it is. */
export function coverInstallments(
  installments: readonly Installment[],
  money: { soldCents: number; paidCents: number; remittedCents: number },
): InstallmentCoverage[] {
  const amounts = installmentAmounts(money.soldCents, installments);
  let accumulatedCents = 0;
  return installments.map((installment, index) => {
    const amountCents = amounts[index]!;
    accumulatedCents += amountCents;
    return {
      number: installment.number,
      dueOn: installment.dueOn,
      amountCents,
      status: statusOf(accumulatedCents, money),
      missingCents: Math.min(Math.max(accumulatedCents - money.remittedCents, 0), amountCents),
    };
  });
}

function statusOf(accumulatedCents: number, money: { paidCents: number; remittedCents: number }): InstallmentStatus {
  if (money.remittedCents >= accumulatedCents) return 'remitted';
  if (money.paidCents >= accumulatedCents) return 'ready';
  return 'short';
}
