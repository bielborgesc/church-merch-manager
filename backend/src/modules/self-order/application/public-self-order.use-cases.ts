import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type { Environment } from '../../../config/environment.js';
import { submissionGuard } from '../../../shared/submission-guard/submission-claims.js';
import { clientKey } from '../../../shared/rate-limit/client-key.js';
import { RateLimiter, type RateLimitRule } from '../../../shared/rate-limit/rate-limiter.js';
import { Clock } from '../../../shared/time/clock.js';
import { CampaignRepository } from '../../campaign/application/ports/campaign-repository.js';
import type { Batch, Campaign } from '../../campaign/domain/campaign.js';
import type { NewItem, PricedItem } from '../../orders/domain/order-rules.js';
import { generateCode } from '../domain/request-code.js';
import { reviewSelfOrder, selfOrderStatus, totalOf, type SelfOrderStatus } from '../domain/self-order.js';
import { AntiBotVerifier } from './ports/anti-bot-verifier.js';
import { OrderRequestStore } from './ports/order-request-store.js';
import { antiBotFailed, linkNotFound, selfOrderClosed, tooManyOrders, tooManyPending } from './self-order-errors.js';

const MINUTE_SECONDS = 60;
const DAY_SECONDS = 24 * 60 * MINUTE_SECONDS;

/**
 * RN-38 (contract, section 10), counted in PostgreSQL. Only sends that passed the
 * validation use up the per-IP limits, so a script posting junk cannot block the
 * people behind the same address; junk has its own, higher limit.
 */
const LIMITS = {
  pageReads: { bucket: 'self-order:read:ip', limit: 60, windowSeconds: MINUTE_SECONDS },
  anyAttempt: { bucket: 'self-order:attempt:ip', limit: 60, windowSeconds: 10 * MINUTE_SECONDS },
  validPerIpShort: { bucket: 'self-order:ip:10min', limit: 5, windowSeconds: 10 * MINUTE_SECONDS },
  validPerIpDay: { bucket: 'self-order:ip:day', limit: 20, windowSeconds: DAY_SECONDS },
  validPerPhoneDay: { bucket: 'self-order:phone:day', limit: 3, windowSeconds: DAY_SECONDS },
} satisfies Record<string, RateLimitRule>;
/** A taken code is 1 in 244 million per pending request; a few tries are plenty. */
const MAX_CODE_ATTEMPTS = 5;

export interface PublicCampaignPage {
  campaign: Campaign;
  status: SelfOrderStatus;
  batch: Batch | null;
  maxItems: number;
  antiBotSiteKey: string | null;
}

export interface SelfOrderSubmission {
  name: string;
  phone: string;
  items: NewItem[];
  consent: boolean;
  /** Honeypot: people never see it, so it arrives empty. */
  website: string;
  antiBotToken: string | null;
}

export interface SelfOrderReceipt {
  code: string;
  name: string;
  batchNumber: number;
  items: PricedItem[];
  totalCents: number;
}

/** The public order page (RN-36 to RN-39): no login, so every check is here. */
@Injectable()
export class PublicSelfOrderUseCases {
  private readonly maxItems: number;
  private readonly maxPending: number;

  constructor(
    private readonly campaigns: CampaignRepository,
    private readonly requests: OrderRequestStore,
    private readonly limiter: RateLimiter,
    private readonly antiBot: AntiBotVerifier,
    private readonly clock: Clock,
    config: ConfigService<Environment, true>,
  ) {
    this.maxItems = config.get('SELF_ORDER_MAX_ITEMS', { infer: true });
    this.maxPending = config.get('SELF_ORDER_MAX_PENDING', { infer: true });
  }

  async page(slug: string, clientIp: string): Promise<PublicCampaignPage> {
    if (!(await this.limiter.tryCount(LIMITS.pageReads, clientKey(clientIp)))) throw tooManyOrders();
    const campaign = await this.campaignAt(slug);
    const { status, batch } = selfOrderStatus(campaign, this.clock.today());
    return { campaign, status, batch, maxItems: this.maxItems, antiBotSiteKey: this.antiBot.siteKey };
  }

  /**
   * Saves an order waiting for confirmation (RN-40). Never looks people up, so the
   * answer is the same whether the name or the phone exist (RN-38).
   */
  async submit(slug: string, submission: SelfOrderSubmission, clientIp: string, idempotencyKey: string | null = null): Promise<SelfOrderReceipt> {
    const ip = clientKey(clientIp);
    if (!(await this.limiter.tryCount(LIMITS.anyAttempt, ip))) throw tooManyOrders();

    const campaign = await this.campaignAt(slug);
    const { batch } = selfOrderStatus(campaign, this.clock.today());
    if (!batch) throw selfOrderClosed();
    const order = reviewSelfOrder(submission, campaign, batch, this.maxItems);
    const receipt = (code: string): SelfOrderReceipt => ({
      code,
      name: order.name,
      batchNumber: batch.number,
      items: order.items,
      totalCents: totalOf(order.items),
    });

    const withinIpLimits =
      (await this.limiter.tryCount(LIMITS.validPerIpShort, ip)) && (await this.limiter.tryCount(LIMITS.validPerIpDay, ip));
    if (!withinIpLimits) throw tooManyOrders();
    // A filled honeypot gets the same success, and nothing is saved: the robot does
    // not learn it was caught.
    if (submission.website.trim() !== '') return receipt(newCode());
    if (!(await this.antiBot.verify(submission.antiBotToken, clientIp))) throw antiBotFailed();
    if (!(await this.limiter.tryCount(LIMITS.validPerPhoneDay, `${campaign.id}|${order.phone}`))) throw tooManyOrders();
    // A ceiling on what waits, so a flood cannot bury the real orders in the queue.
    if ((await this.requests.countPending(campaign.id)) >= this.maxPending) throw tooManyPending();

    const consentAt = this.clock.now();
    // Anonymous: the key is scoped to the campaign, and a UUID cannot be guessed. The
    // content is what the person typed (the anti-bot token changes on every try).
    const content = { name: order.name, phone: order.phone, items: submission.items };
    const guard = idempotencyKey ? submissionGuard(idempotencyKey, 'self-order:submit', campaign.id, content) : null;
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      const code = newCode();
      const outcome = await this.requests.add({ campaignId: campaign.id, batchId: batch.id, code, ...order, consentAt }, guard);
      if (outcome.kind === 'added') return receipt(code);
      if (outcome.kind === 'repeated') return this.receiptOf(outcome.requestId, campaign.id);
    }
    throw new Error('Could not find a free order code');
  }

  private async receiptOf(requestId: string, campaignId: string): Promise<SelfOrderReceipt> {
    const saved = await this.requests.findById(requestId, campaignId);
    if (!saved) throw linkNotFound();
    return { code: saved.code, name: saved.name, batchNumber: saved.batch.number, items: saved.items, totalCents: totalOf(saved.items) };
  }

  /** Only the active campaign answers, and only at its current slug. */
  private async campaignAt(slug: string): Promise<Campaign> {
    const campaign = await this.campaigns.findActive();
    if (campaign?.selfOrder.slug !== slug) throw linkNotFound();
    return campaign;
  }
}

function newCode(): string {
  return generateCode((size) => randomBytes(size));
}
