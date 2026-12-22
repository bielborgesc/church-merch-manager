import type { NextFunction, Request, Response } from 'express';

/** Answers hold tokens, phones and money: no browser or proxy may keep them. */
export function forbidCaching(_request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Cache-Control', 'no-store');
  next();
}
