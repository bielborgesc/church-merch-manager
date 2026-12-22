import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { z } from 'zod';
import { IdempotencyKey } from '../../../shared/http/idempotency-key.js';
import { UuidParam } from '../../../shared/http/uuid-param.pipe.js';
import { ZodPipe } from '../../../shared/http/zod-body.pipe.js';
import { Clock } from '../../../shared/time/clock.js';
import type { User } from '../../auth/domain/user.js';
import { CurrentUser, Public, Requires } from '../../auth/presentation/auth.decorators.js';
import { toOrderDetail } from '../../orders/presentation/order.view.js';
import { OrderRequestsUseCases } from '../application/order-requests.use-cases.js';
import { PublicSelfOrderUseCases } from '../application/public-self-order.use-cases.js';
import { confirmBody, declineBody, requestsQuery, selfOrderBody } from './self-order.schemas.js';
import { toOrderRequestView, toPublicCampaignView } from './self-order.view.js';

const requestId = new UuidParam('Pedido não encontrado.');
const UNKNOWN_IP = 'unknown';

/**
 * Contract, section 10. Public: no token and no cookie. The POST still needs the
 * X-Requested-With header (global middleware), and CORS only allows FRONTEND_URL.
 */
@Controller('public/campaigns/:slug')
export class PublicSelfOrderController {
  constructor(private readonly selfOrder: PublicSelfOrderUseCases) {}

  @Public()
  @Get()
  async page(@Param('slug') slug: string, @Req() request: Request) {
    return toPublicCampaignView(await this.selfOrder.page(slug, request.ip ?? UNKNOWN_IP));
  }

  @Public()
  @Post('orders')
  async submit(
    @Param('slug') slug: string,
    @Body(new ZodPipe(selfOrderBody)) body: z.infer<typeof selfOrderBody>,
    @Req() request: Request,
    @IdempotencyKey() idempotencyKey: string | null,
  ) {
    return this.selfOrder.submit(slug, body, request.ip ?? UNKNOWN_IP, idempotencyKey);
  }
}

/** Contract, section 11: the "Para confirmar" queue, admin and secretary. */
@Controller('order-requests')
export class OrderRequestsController {
  constructor(
    private readonly requests: OrderRequestsUseCases,
    private readonly clock: Clock,
  ) {}

  @Get()
  @Requires('requests:review')
  async list(@Query(new ZodPipe(requestsQuery)) query: z.infer<typeof requestsQuery>) {
    const page = await this.requests.list({ status: query.status, limit: query.limit, after: query.cursor ?? null });
    return { items: page.items.map(toOrderRequestView), nextCursor: page.nextAfter, total: page.total };
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @Requires('requests:review')
  async confirm(
    @Param('id', requestId) id: string,
    @Body(new ZodPipe(confirmBody)) body: z.infer<typeof confirmBody>,
    @CurrentUser() user: User,
    @IdempotencyKey() idempotencyKey: string | null,
  ) {
    const { request, order } = await this.requests.confirm(id, body.personId, user, idempotencyKey);
    const detail = toOrderDetail(order, this.clock.today());
    // The confirmation message uses the order the items joined, which may hold earlier items.
    const finalOrder = { id: detail.id, totalCents: detail.totals.totalCents, dueCents: detail.totals.dueCents };
    return { request: toOrderRequestView(request), order: detail, finalOrder };
  }

  @Post(':id/decline')
  @HttpCode(200)
  @Requires('requests:review')
  async decline(
    @Param('id', requestId) id: string,
    @Body(new ZodPipe(declineBody)) body: z.infer<typeof declineBody>,
    @CurrentUser() user: User,
  ) {
    return toOrderRequestView(await this.requests.decline(id, body.reason, user));
  }
}
