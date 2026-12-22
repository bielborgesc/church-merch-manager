/**
 * What went wrong, in terms of the business. The HTTP layer turns the kind into a
 * status code; the domain never knows about HTTP.
 */
export type ErrorKind =
  | 'validation'
  | 'unauthenticated'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'too_large'
  | 'unprocessable'
  | 'rate_limited';

export class DomainError extends Error {
  constructor(
    readonly kind: ErrorKind,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const VALIDATION_MESSAGE = 'Confira os campos destacados.';

/** One message per invalid field; nested fields use dots ("pix.key"). */
export class ValidationError extends DomainError {
  constructor(readonly fields: Record<string, string>) {
    super('validation', 'VALIDATION_ERROR', VALIDATION_MESSAGE);
  }
}

export function notFound(message: string): DomainError {
  return new DomainError('not_found', 'NOT_FOUND', message);
}

export function forbidden(message = 'Seu perfil não pode fazer isso.'): DomainError {
  return new DomainError('forbidden', 'FORBIDDEN', message);
}

/** Throws when there is at least one field error. */
export function assertNoFieldErrors(fields: Record<string, string>): void {
  if (Object.keys(fields).length > 0) throw new ValidationError(fields);
}
