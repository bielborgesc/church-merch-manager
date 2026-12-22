import type { NextFunction, Request, Response } from 'express';
import type { ErrorBody } from './api-exception.js';

export const REQUESTED_WITH_HEADER = 'x-requested-with';
export const REQUESTED_WITH_VALUE = 'merchly';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Every request that changes something must carry X-Requested-With: merchly. A form
 * on another site cannot set it without a CORS preflight, which only the frontend's
 * origin passes: a defense against CSRF on top of SameSite cookies.
 */
export function requireRequestedWith(request: Request, response: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(request.method) || request.get(REQUESTED_WITH_HEADER) === REQUESTED_WITH_VALUE) {
    next();
    return;
  }
  const body: ErrorBody = { error: { code: 'FORBIDDEN', message: 'Requisição recusada.' } };
  response.status(403).json(body);
}
