import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { ValidationError } from '../domain/domain-error.js';

export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The optional Idempotency-Key header (contract, section 1): a UUID the front makes
 * for each intention to send. Null when absent; anything else than a UUID is a 400.
 */
export const IdempotencyKey = createParamDecorator((_data: unknown, context: ExecutionContext): string | null => {
  const value = context.switchToHttp().getRequest<Request>().header(IDEMPOTENCY_KEY_HEADER);
  if (value === undefined) return null;
  if (!UUID.test(value)) throw new ValidationError({ [IDEMPOTENCY_KEY_HEADER]: 'Use um UUID.' });
  return value.toLowerCase();
});
