import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { isoDate, optionalNote, uuid } from '../../../shared/http/schemas.js';
import { UuidParam } from '../../../shared/http/uuid-param.pipe.js';
import { IdempotencyKey } from '../../../shared/http/idempotency-key.js';
import { ZodPipe } from '../../../shared/http/zod-body.pipe.js';
import type { User } from '../../auth/domain/user.js';
import { CurrentUser, Requires } from '../../auth/presentation/auth.decorators.js';
import { instant } from '../../orders/presentation/order.view.js';
import { SummaryUseCases, type Summary } from '../application/summary.use-cases.js';

const MAX_NOTE = 140;
const MAX_REMITTANCE_CENTS = 1_000_000_000;

const summaryQuery = z.object({ batchId: uuid('Lote não encontrado.').optional() });

const remittanceBody = z.object({
  amountCents: z
    .number({ error: 'Digite um valor.' })
    .int('Digite um valor em centavos.')
    .positive('Digite um valor maior que zero.')
    .max(MAX_REMITTANCE_CENTS, 'Valor alto demais. Confira.'),
  paidOn: isoDate('Escolha a data do repasse.'),
  note: optionalNote(MAX_NOTE),
});

const reasonBody = z.object({ reason: optionalNote(MAX_NOTE) });

/** The Summary of the contract, section 8, with instants in São Paulo time. */
function toSummaryView(summary: Summary) {
  return {
    batchId: summary.batchId,
    people: summary.people,
    money: summary.money,
    items: summary.items,
    installments: summary.installments,
    remittances: summary.remittances.map((remittance) => ({
      ...remittance,
      createdAt: instant(remittance.createdAt),
      voided: remittance.voided ? { ...remittance.voided, at: instant(remittance.voided.at) } : null,
    })),
    grid: summary.grid,
    pendingRequests: summary.pendingRequests,
  };
}

/** Sections 8 and 9 of the contract. */
@Controller()
export class SummaryController {
  constructor(private readonly summaries: SummaryUseCases) {}

  @Get('summary')
  async summary(@Query(new ZodPipe(summaryQuery)) query: z.infer<typeof summaryQuery>) {
    return toSummaryView(await this.summaries.summary(query.batchId ?? null));
  }

  @Post('batches/:id/remittances')
  @Requires('remittances:register')
  async register(
    @Param('id', new UuidParam('Lote não encontrado.')) batchId: string,
    @Body(new ZodPipe(remittanceBody)) body: z.infer<typeof remittanceBody>,
    @CurrentUser() user: User,
    @IdempotencyKey() idempotencyKey: string | null,
  ) {
    return toSummaryView(await this.summaries.register(batchId, body, user, idempotencyKey));
  }

  @Post('remittances/:id/void')
  @HttpCode(200)
  @Requires('remittances:void')
  async void(
    @Param('id', new UuidParam('Repasse não encontrado.')) remittanceId: string,
    @Body(new ZodPipe(reasonBody)) body: z.infer<typeof reasonBody>,
    @CurrentUser() user: User,
  ) {
    return toSummaryView(await this.summaries.void(remittanceId, body.reason, user));
  }
}
