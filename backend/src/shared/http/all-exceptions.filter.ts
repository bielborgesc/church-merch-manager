import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { DomainError, ValidationError, type ErrorKind } from '../domain/domain-error.js';
import type { ErrorBody } from './api-exception.js';

const STATUS_BY_KIND: Record<ErrorKind, number> = {
  validation: HttpStatus.BAD_REQUEST,
  unauthenticated: HttpStatus.UNAUTHORIZED,
  forbidden: HttpStatus.FORBIDDEN,
  not_found: HttpStatus.NOT_FOUND,
  conflict: HttpStatus.CONFLICT,
  too_large: HttpStatus.PAYLOAD_TOO_LARGE,
  unprocessable: HttpStatus.UNPROCESSABLE_ENTITY,
  rate_limited: HttpStatus.TOO_MANY_REQUESTS,
};

const GENERIC_BY_STATUS: Record<number, { code: string; message: string }> = {
  400: { code: 'VALIDATION_ERROR', message: 'Confira os dados enviados.' },
  401: { code: 'UNAUTHENTICATED', message: 'Sua sessão terminou. Entre de novo.' },
  403: { code: 'FORBIDDEN', message: 'Seu perfil não pode fazer isso.' },
  404: { code: 'NOT_FOUND', message: 'Não encontrado.' },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'O envio é grande demais.' },
  429: { code: 'TOO_MANY_ATTEMPTS', message: 'Muitas tentativas. Espere um minuto e tente de novo.' },
};
const UNEXPECTED = { code: 'UNEXPECTED', message: 'Algo deu errado. Tente de novo em instantes.' };

/**
 * Every error leaves in the contract's envelope. Server errors only go to the log,
 * with the stack but never the request body (it may hold passwords or phones).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.describe(exception);
    if (status >= 500) {
      this.logger.error('Unhandled exception', exception instanceof Error ? exception.stack : undefined);
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    response.status(status).json(body);
  }

  private describe(exception: unknown): { status: number; body: ErrorBody } {
    if (exception instanceof DomainError) {
      const fields = exception instanceof ValidationError ? { fields: exception.fields } : {};
      const details = exception.details ? { details: exception.details } : {};
      return {
        status: STATUS_BY_KIND[exception.kind],
        body: { error: { code: exception.code, message: exception.message, ...fields, ...details } },
      };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      if (isErrorBody(payload)) return { status, body: payload };
      return { status, body: { error: GENERIC_BY_STATUS[status] ?? UNEXPECTED } };
    }
    if (isClientHttpError(exception)) {
      const status = exception.statusCode;
      return { status, body: { error: GENERIC_BY_STATUS[status] ?? GENERIC_BY_STATUS[400]! } };
    }
    return { status: HttpStatus.INTERNAL_SERVER_ERROR, body: { error: UNEXPECTED } };
  }
}

function isErrorBody(value: unknown): value is ErrorBody {
  return typeof value === 'object' && value !== null && 'error' in value && typeof value.error === 'object';
}

/** Errors raised by Express itself, such as a malformed JSON body. */
function isClientHttpError(exception: unknown): exception is Error & { statusCode: number } {
  return (
    exception instanceof Error &&
    'statusCode' in exception &&
    typeof exception.statusCode === 'number' &&
    exception.statusCode >= 400 &&
    exception.statusCode < 500
  );
}
