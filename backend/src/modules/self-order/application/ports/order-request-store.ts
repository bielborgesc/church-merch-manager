import type { SubmissionClaims, SubmissionGuard } from '../../../../shared/submission-guard/submission-claims.js';
import type { PricedItem } from '../../../orders/domain/order-rules.js';
import type { OrderRequest, OrderRequestStatus } from '../../domain/order-request.js';

export interface NewOrderRequest {
  campaignId: string;
  batchId: string;
  code: string;
  name: string;
  phone: string;
  consentAt: Date;
  items: PricedItem[];
}

/** Writes of the "Para confirmar" queue, inside one transaction. */
export interface OrderRequestsTransaction extends SubmissionClaims {
  /** Locks the request row until the end; null when it does not exist in the campaign. */
  lock(requestId: string, campaignId: string): Promise<OrderRequest | null>;
  personExists(personId: string): Promise<boolean>;
  /**
   * Who already has this phone. Holds a lock on the phone until the end, so two
   * confirmations cannot both register a new person with it.
   */
  lockPhoneOwner(phone: string): Promise<string | null>;
  createPerson(person: { name: string; searchName: string; phone: string; createdBy: string }): Promise<string>;
  /** RN-08: the person's order in the batch, created if missing. */
  openOrder(personId: string, batchId: string, userId: string): Promise<string>;
  addItems(orderId: string, items: readonly PricedItem[], userId: string): Promise<void>;
  markConfirmed(requestId: string, userId: string, orderId: string): Promise<void>;
  markDeclined(requestId: string, userId: string, reason: string | null): Promise<void>;
}

export type AddOutcome =
  | { kind: 'added'; requestId: string }
  | { kind: 'repeated'; requestId: string }
  /** The code is already used in the campaign: draw another one. */
  | { kind: 'code_taken' };

export interface RequestPageQuery {
  status: OrderRequestStatus;
  limit: number;
  /** Id of the last request of the previous page; null for the first page. */
  after: string | null;
}

export interface RequestPage {
  requests: OrderRequest[];
  /** Id to pass as `after` for the next page; null on the last page. */
  nextAfter: string | null;
  /** All requests with the status, across pages (the menu counter). */
  total: number;
}

export abstract class OrderRequestStore {
  /**
   * Saves a new request. With a guard (Idempotency-Key), a send already saved with
   * the same key gives back that request instead.
   */
  abstract add(request: NewOrderRequest, guard: SubmissionGuard | null): Promise<AddOutcome>;

  abstract countPending(campaignId: string): Promise<number>;

  /** Oldest first, a page at a time. */
  abstract findPage(campaignId: string, query: RequestPageQuery): Promise<RequestPage>;

  abstract findById(requestId: string, campaignId: string): Promise<OrderRequest | null>;

  /** Oldest first. */
  abstract findAll(campaignId: string, filter: { status?: OrderRequestStatus; batchId?: string }): Promise<OrderRequest[]>;

  abstract transaction<T>(work: (tx: OrderRequestsTransaction) => Promise<T>): Promise<T>;
}
