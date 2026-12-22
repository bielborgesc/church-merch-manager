import { Injectable } from '@nestjs/common';
import { submissionGuard } from '../../../shared/submission-guard/submission-claims.js';
import type { User } from '../../auth/domain/user.js';
import { GetCurrentCampaignUseCase } from '../../campaign/application/get-current-campaign.use-case.js';
import { OrderReader } from '../../orders/application/ports/order-reader.js';
import type { Order } from '../../orders/domain/order.js';
import { PeopleUseCases, type DuplicateMatch } from '../../people/application/people.use-cases.js';
import { searchKey } from '../../people/domain/person.js';
import { assertPending, choosePerson, pendingTotals, type OrderRequest, type PendingTotals } from '../domain/order-request.js';
import { OrderRequestStore, type RequestPageQuery } from './ports/order-request-store.js';
import { requestNotFound } from './self-order-errors.js';

const STATUS_OK = 200;

export interface ReviewedRequest {
  request: OrderRequest;
  /** RN-41: possible duplicates, only while pending. */
  matches: DuplicateMatch[];
}

/** The "Para confirmar" queue (RN-40 to RN-42). */
@Injectable()
export class OrderRequestsUseCases {
  constructor(
    private readonly requests: OrderRequestStore,
    private readonly campaigns: GetCurrentCampaignUseCase,
    private readonly people: PeopleUseCases,
    private readonly orders: OrderReader,
  ) {}

  async list(query: RequestPageQuery): Promise<{ items: ReviewedRequest[]; nextAfter: string | null; total: number }> {
    const campaign = await this.campaigns.execute();
    const page = await this.requests.findPage(campaign.id, query);
    const items = await Promise.all(page.requests.map((request) => this.withMatches(request)));
    return { items, nextAfter: page.nextAfter, total: page.total };
  }

  async pendingTotals(campaignId: string, batchId?: string): Promise<PendingTotals> {
    return pendingTotals(await this.requests.findAll(campaignId, { status: 'pending', batchId }));
  }

  /**
   * Turns the request into a real order, in one transaction. The request row is
   * locked first, so a second confirmation waits and then finds it decided.
   */
  async confirm(
    requestId: string,
    personId: string | null,
    user: User,
    idempotencyKey: string | null = null,
  ): Promise<{ request: ReviewedRequest; order: Order }> {
    const campaign = await this.campaigns.execute();
    // Without a key a repeated confirmation finds the request decided (409); with one,
    // the same key gets the first answer again.
    const guard = idempotencyKey ? submissionGuard(idempotencyKey, 'requests:confirm', user.id, requestId, personId) : null;
    const orderId = await this.requests.transaction(async (tx) => {
      const earlier = guard ? await tx.claim(guard) : null;
      if (earlier) return earlier.resourceId;
      const request = await tx.lock(requestId, campaign.id);
      if (!request) throw requestNotFound();
      assertPending(request);

      const choice = choosePerson({
        personId,
        personExists: personId ? await tx.personExists(personId) : false,
        phoneOwnerId: personId ? null : await tx.lockPhoneOwner(request.phone),
      });
      const chosenId =
        'join' in choice
          ? choice.join
          : await tx.createPerson({ name: request.name, searchName: searchKey(request.name), phone: request.phone, createdBy: user.id });

      // The batch of the request even if it closed, and the prices the person saw (RN-41).
      const orderId = await tx.openOrder(chosenId, request.batch.id, user.id);
      await tx.addItems(orderId, request.items, user.id);
      await tx.markConfirmed(requestId, user.id, orderId);
      if (guard) await tx.complete(guard, { resourceId: orderId, status: STATUS_OK });
      return orderId;
    });
    const [request, order] = await Promise.all([this.get(requestId, campaign.id), this.orders.findById(orderId)]);
    if (!order) throw requestNotFound();
    return { request, order };
  }

  async decline(requestId: string, reason: string | null, user: User): Promise<ReviewedRequest> {
    const campaign = await this.campaigns.execute();
    await this.requests.transaction(async (tx) => {
      const request = await tx.lock(requestId, campaign.id);
      if (!request) throw requestNotFound();
      assertPending(request);
      await tx.markDeclined(requestId, user.id, reason);
    });
    return this.get(requestId, campaign.id);
  }

  private async get(requestId: string, campaignId: string): Promise<ReviewedRequest> {
    const request = await this.requests.findById(requestId, campaignId);
    if (!request) throw requestNotFound();
    return this.withMatches(request);
  }

  private async withMatches(request: OrderRequest): Promise<ReviewedRequest> {
    const matches = request.status === 'pending' ? await this.people.matchesFor(request.name, request.phone) : [];
    return { request, matches };
  }
}
