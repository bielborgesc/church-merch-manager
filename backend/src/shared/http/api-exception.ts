import { HttpException } from '@nestjs/common';

/** The contract's error envelope: { error: { code, message, fields?, details? } }. */
export interface ErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
    details?: Record<string, unknown>;
  };
}

/** An HTTP error that already carries the contract's code and message. */
export class ApiException extends HttpException {
  constructor(status: number, code: string, message: string, extra: Omit<ErrorBody['error'], 'code' | 'message'> = {}) {
    super({ error: { code, message, ...extra } } satisfies ErrorBody, status);
  }
}
