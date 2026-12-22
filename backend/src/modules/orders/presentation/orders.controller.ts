import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';
import { UuidParam } from '../../../shared/http/uuid-param.pipe.js';
import { IdempotencyKey } from '../../../shared/http/idempotency-key.js';
import { ZodPipe } from '../../../shared/http/zod-body.pipe.js';
import { Clock } from '../../../shared/time/clock.js';
import type { User } from '../../auth/domain/user.js';
import { CurrentUser, Requires } from '../../auth/presentation/auth.decorators.js';
import { DeliveriesUseCase } from '../application/deliveries.use-case.js';
import { ItemChangesUseCase } from '../application/item-changes.use-case.js';
import { OrderQueries } from '../application/order-queries.use-case.js';
import { PaymentsUseCase } from '../application/payments.use-case.js';
import { PlaceOrderUseCase } from '../application/place-order.use-case.js';
import { PromiseUseCase } from '../application/promise.use-case.js';
import type { Order } from '../domain/order.js';
import {
  addItemsBody,
  deliveryBody,
  listQuery,
  paymentBody,
  placeOrderBody,
  promiseBody,
  reasonBody,
  transferBody,
} from './order.schemas.js';
import { toOrderDetail, toOrderSummary } from './order.view.js';

const orderId = new UuidParam('Pedido não encontrado.');
const itemId = new UuidParam('Peça não encontrada.');
const paymentId = new UuidParam('Pagamento não encontrado.');

/** Sections 5, 6 and 7 of the contract. Controllers only translate HTTP. */
@Controller()
export class OrdersController {
  constructor(
    private readonly queries: OrderQueries,
    private readonly placeOrder: PlaceOrderUseCase,
    private readonly itemChanges: ItemChangesUseCase,
    private readonly promises: PromiseUseCase,
    private readonly payments: PaymentsUseCase,
    private readonly deliveries: DeliveriesUseCase,
    private readonly clock: Clock,
  ) {}

  private detail(order: Order) {
    return toOrderDetail(order, this.clock.today());
  }

  @Get('orders')
  async list(@Query(new ZodPipe(listQuery)) query: z.infer<typeof listQuery>) {
    const today = this.clock.today();
    return (await this.queries.list(query)).map((order) => toOrderSummary(order, today));
  }

  @Get('orders/:id')
  async get(@Param('id', orderId) id: string) {
    return this.detail(await this.queries.get(id));
  }

  @Post('orders')
  @Requires('orders:create')
  async create(
    @Body(new ZodPipe(placeOrderBody)) body: z.infer<typeof placeOrderBody>,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) response: Response,
    @IdempotencyKey() idempotencyKey: string | null,
  ) {
    const { order, created } = await this.placeOrder.place(body, user, idempotencyKey);
    response.status(created ? 201 : 200);
    return this.detail(order);
  }

  @Post('orders/:id/items')
  @HttpCode(200)
  @Requires('orders:create')
  async addItems(
    @Param('id', orderId) id: string,
    @Body(new ZodPipe(addItemsBody)) body: z.infer<typeof addItemsBody>,
    @CurrentUser() user: User,
    @IdempotencyKey() idempotencyKey: string | null,
  ) {
    return this.detail(await this.placeOrder.addItems(id, body.items, user, idempotencyKey));
  }

  @Post('items/:id/cancel')
  @HttpCode(200)
  @Requires('items:change')
  async cancelItem(@Param('id', itemId) id: string, @Body(new ZodPipe(reasonBody)) body: z.infer<typeof reasonBody>, @CurrentUser() user: User) {
    return this.detail(await this.itemChanges.cancel(id, body.reason, user));
  }

  @Post('items/:id/transfer')
  @HttpCode(200)
  @Requires('items:change')
  async transferItem(
    @Param('id', itemId) id: string,
    @Body(new ZodPipe(transferBody)) body: z.infer<typeof transferBody>,
    @CurrentUser() user: User,
  ) {
    const { from, to } = await this.itemChanges.transfer(id, body.personId, user);
    return { from: this.detail(from), to: this.detail(to) };
  }

  @Put('orders/:id/promise')
  @Requires('promises:change')
  async setPromise(
    @Param('id', orderId) id: string,
    @Body(new ZodPipe(promiseBody)) body: z.infer<typeof promiseBody>,
    @CurrentUser() user: User,
  ) {
    return this.detail(await this.promises.set(id, body.dueOn, body.note, user));
  }

  @Delete('orders/:id/promise')
  @Requires('promises:change')
  async clearPromise(@Param('id', orderId) id: string) {
    return this.detail(await this.promises.clear(id));
  }

  @Post('orders/:id/payments')
  @Requires('payments:register')
  async registerPayment(
    @Param('id', orderId) id: string,
    @Body(new ZodPipe(paymentBody)) body: z.infer<typeof paymentBody>,
    @CurrentUser() user: User,
    @IdempotencyKey() idempotencyKey: string | null,
  ) {
    return this.detail(await this.payments.register(id, body, user, idempotencyKey));
  }

  @Post('payments/:id/void')
  @HttpCode(200)
  @Requires('payments:void')
  async voidPayment(@Param('id', paymentId) id: string, @Body(new ZodPipe(reasonBody)) body: z.infer<typeof reasonBody>, @CurrentUser() user: User) {
    return this.detail(await this.payments.void(id, body.reason, user));
  }

  @Post('orders/:id/deliveries')
  @HttpCode(200)
  @Requires('deliveries:register')
  async deliver(
    @Param('id', orderId) id: string,
    @Body(new ZodPipe(deliveryBody)) body: z.infer<typeof deliveryBody>,
    @CurrentUser() user: User,
    @IdempotencyKey() idempotencyKey: string | null,
  ) {
    return this.detail(await this.deliveries.deliver(id, body.itemIds, body.pickedUpBy, user, idempotencyKey));
  }

  @Delete('items/:id/delivery')
  @Requires('deliveries:register')
  async undoDelivery(@Param('id', itemId) id: string) {
    return this.detail(await this.deliveries.undo(id));
  }
}
