import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { Public } from '../../auth/presentation/auth.decorators.js';

/** For the container healthcheck: the process answers and the database is reachable. */
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async check(): Promise<{ status: 'ok' }> {
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }
}
