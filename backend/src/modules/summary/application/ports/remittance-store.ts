import type { IsoDate } from '../../../../shared/domain/calendar.js';
import type { SubmissionClaims } from '../../../../shared/submission-guard/submission-claims.js';
import type { Remittance } from '../../domain/remittance.js';

export interface RemittancesTransaction extends SubmissionClaims {
  /** Locks the remittance row; null when it does not exist. */
  lock(remittanceId: string): Promise<{ id: string; batchId: string; voided: boolean } | null>;
  add(remittance: { batchId: string; amountCents: number; paidOn: IsoDate; note: string | null; registeredBy: string }): Promise<void>;
  void(remittanceId: string, userId: string, reason: string | null): Promise<void>;
}

export abstract class RemittanceStore {
  /** Remittances of the campaign, or of one of its batches. */
  abstract findAll(campaignId: string, batchId?: string): Promise<Remittance[]>;

  abstract transaction<T>(work: (tx: RemittancesTransaction) => Promise<T>): Promise<T>;
}
