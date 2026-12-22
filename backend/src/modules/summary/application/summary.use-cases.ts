import { Injectable } from '@nestjs/common';
import type { IsoDate } from '../../../shared/domain/calendar.js';
import { DomainError, notFound } from '../../../shared/domain/domain-error.js';
import { submissionGuard } from '../../../shared/submission-guard/submission-claims.js';
import { Clock } from '../../../shared/time/clock.js';
import type { User } from '../../auth/domain/user.js';
import { GetCurrentCampaignUseCase } from '../../campaign/application/get-current-campaign.use-case.js';
import type { Campaign } from '../../campaign/domain/campaign.js';
import { OrderReader } from '../../orders/application/ports/order-reader.js';
import { OrderRequestsUseCases } from '../../self-order/application/order-requests.use-cases.js';
import type { PendingTotals } from '../../self-order/domain/order-request.js';
import { assertNotFuture } from '../../orders/domain/order-rules.js';
import { coverInstallments, type InstallmentCoverage } from '../domain/installments.js';
import { newestFirst, remittedCentsOf, type Remittance } from '../domain/remittance.js';
import { overviewOf, type OrdersOverview } from '../domain/summary.js';
import { RemittanceStore } from './ports/remittance-store.js';

const STATUS_CREATED = 201;

export interface Summary extends OrdersOverview {
  batchId: string | null;
  money: OrdersOverview['money'] & { remittedCents: number };
  installments: InstallmentCoverage[];
  remittances: Remittance[];
  /** RN-40: public orders waiting for confirmation, kept out of every other number. */
  pendingRequests: PendingTotals;
}

export interface RemittanceInput {
  amountCents: number;
  paidOn: IsoDate;
  note: string | null;
}

const batchNotFound = () => notFound('Lote não encontrado.');

/** GET /summary and the supplier remittances, which answer with the batch summary. */
@Injectable()
export class SummaryUseCases {
  constructor(
    private readonly campaigns: GetCurrentCampaignUseCase,
    private readonly orders: OrderReader,
    private readonly remittances: RemittanceStore,
    private readonly requests: OrderRequestsUseCases,
    private readonly clock: Clock,
  ) {}

  async summary(batchId: string | null): Promise<Summary> {
    const campaign = await this.campaigns.execute();
    const batch = batchId ? campaign.batches.find((row) => row.id === batchId) : undefined;
    if (batchId && !batch) throw batchNotFound();

    const orders = await this.orders.findAll(campaign.id, batch?.id);
    const remittances = (await this.remittances.findAll(campaign.id, batch?.id)).sort(newestFirst);
    const overview = overviewOf(orders, campaign);
    const money = { ...overview.money, remittedCents: remittedCentsOf(remittances) };
    return {
      ...overview,
      batchId: batch?.id ?? null,
      money,
      installments: batch ? coverInstallments(batch.installments, money) : [],
      remittances,
      pendingRequests: await this.requests.pendingTotals(campaign.id, batch?.id),
    };
  }

  /** Remitting more than the batch total is allowed: the supplier may charge freight. */
  async register(batchId: string, input: RemittanceInput, user: User, idempotencyKey: string | null = null): Promise<Summary> {
    assertBatchOf(await this.campaigns.execute(), batchId);
    assertNotFuture(input.paidOn, this.clock.today(), 'paidOn');
    const guard = submissionGuard(idempotencyKey, 'remittances:register', user.id, batchId, input);
    await this.remittances.transaction(async (tx) => {
      if (await tx.claim(guard)) return;
      await tx.add({ batchId, ...input, registeredBy: user.id });
      await tx.complete(guard, { resourceId: batchId, status: STATUS_CREATED });
    });
    return this.summary(batchId);
  }

  async void(remittanceId: string, reason: string | null, user: User): Promise<Summary> {
    const batchId = await this.remittances.transaction(async (tx) => {
      const remittance = await tx.lock(remittanceId);
      if (!remittance) throw notFound('Repasse não encontrado.');
      if (remittance.voided) throw new DomainError('conflict', 'ALREADY_VOIDED', 'Este repasse já foi desfeito.');
      await tx.void(remittanceId, user.id, reason);
      return remittance.batchId;
    });
    return this.summary(batchId);
  }
}

function assertBatchOf(campaign: Campaign, batchId: string): void {
  if (!campaign.batches.some((batch) => batch.id === batchId)) throw batchNotFound();
}
