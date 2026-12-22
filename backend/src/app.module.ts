import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnvironment } from './config/environment.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CampaignModule } from './modules/campaign/campaign.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { PeopleModule } from './modules/people/people.module.js';
import { SelfOrderModule } from './modules/self-order/self-order.module.js';
import { SummaryModule } from './modules/summary/summary.module.js';
import { PrismaModule } from './shared/prisma/prisma.module.js';
import { RateLimitModule } from './shared/rate-limit/rate-limit.module.js';
import { TimeModule } from './shared/time/time.module.js';

@Module({
  imports: [
    // The environment is read from process.env only (node --env-file loads .env).
    ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, validate: validateEnvironment }),
    PrismaModule,
    RateLimitModule,
    TimeModule,
    AuthModule,
    CampaignModule,
    PeopleModule,
    OrdersModule,
    SelfOrderModule,
    SummaryModule,
    HealthModule,
  ],
})
export class AppModule {}
