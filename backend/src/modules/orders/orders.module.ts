import { Module } from '@nestjs/common';
import { CampaignModule } from '../campaign/campaign.module.js';
import { DeliveriesUseCase } from './application/deliveries.use-case.js';
import { ItemChangesUseCase } from './application/item-changes.use-case.js';
import { OrderQueries } from './application/order-queries.use-case.js';
import { PaymentsUseCase } from './application/payments.use-case.js';
import { PlaceOrderUseCase } from './application/place-order.use-case.js';
import { OrderReader } from './application/ports/order-reader.js';
import { OrdersStore } from './application/ports/orders-store.js';
import { PromiseUseCase } from './application/promise.use-case.js';
import { PrismaOrderReader } from './infrastructure/prisma-order.reader.js';
import { PrismaOrdersStore } from './infrastructure/prisma-orders.store.js';
import { OrdersController } from './presentation/orders.controller.js';

@Module({
  imports: [CampaignModule],
  controllers: [OrdersController],
  providers: [
    OrderQueries,
    PlaceOrderUseCase,
    ItemChangesUseCase,
    PromiseUseCase,
    PaymentsUseCase,
    DeliveriesUseCase,
    { provide: OrderReader, useClass: PrismaOrderReader },
    { provide: OrdersStore, useClass: PrismaOrdersStore },
  ],
  exports: [OrderReader],
})
export class OrdersModule {}
