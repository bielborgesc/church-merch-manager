import { Module } from '@nestjs/common';
import { CampaignModule } from '../campaign/campaign.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { SelfOrderModule } from '../self-order/self-order.module.js';
import { RemittanceStore } from './application/ports/remittance-store.js';
import { SummaryUseCases } from './application/summary.use-cases.js';
import { PrismaRemittanceStore } from './infrastructure/prisma-remittance.store.js';
import { SummaryController } from './presentation/summary.controller.js';

@Module({
  imports: [CampaignModule, OrdersModule, SelfOrderModule],
  controllers: [SummaryController],
  providers: [SummaryUseCases, { provide: RemittanceStore, useClass: PrismaRemittanceStore }],
})
export class SummaryModule {}
