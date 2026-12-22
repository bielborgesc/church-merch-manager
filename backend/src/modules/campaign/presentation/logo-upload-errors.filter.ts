import { Catch, PayloadTooLargeException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import type { ErrorBody } from '../../../shared/http/api-exception.js';

/** Multer stops reading at 1 MB and raises 413; the contract names it FILE_TOO_LARGE. */
@Catch(PayloadTooLargeException)
export class LogoUploadErrorsFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    const body: ErrorBody = { error: { code: 'FILE_TOO_LARGE', message: 'A imagem pode ter até 1 MB.' } };
    host.switchToHttp().getResponse<Response>().status(413).json(body);
  }
}
