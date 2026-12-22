import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../../config/environment.js';
import { CampaignModule } from '../campaign/campaign.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PeopleModule } from '../people/people.module.js';
import { OrderRequestsUseCases } from './application/order-requests.use-cases.js';
import { AntiBotVerifier } from './application/ports/anti-bot-verifier.js';
import { OrderRequestStore } from './application/ports/order-request-store.js';
import { PublicSelfOrderUseCases } from './application/public-self-order.use-cases.js';
import { PrismaOrderRequestStore } from './infrastructure/prisma-order-request.store.js';
import { TurnstileVerifier } from './infrastructure/turnstile-verifier.js';
import { OrderRequestsController, PublicSelfOrderController } from './presentation/self-order.controllers.js';

/** The public order page and the "Para confirmar" queue (RN-36 to RN-43). */
@Module({
  imports: [CampaignModule, PeopleModule, OrdersModule],
  controllers: [PublicSelfOrderController, OrderRequestsController],
  providers: [
    PublicSelfOrderUseCases,
    OrderRequestsUseCases,
    { provide: OrderRequestStore, useClass: PrismaOrderRequestStore },
    {
      provide: AntiBotVerifier,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) =>
        new TurnstileVerifier(config.get('TURNSTILE_SITE_KEY', { infer: true }), config.get('TURNSTILE_SECRET', { infer: true })),
    },
  ],
  exports: [OrderRequestsUseCases],
})
export class SelfOrderModule {}
