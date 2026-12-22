import type { CookieOptions, Request, Response } from 'express';

export const REFRESH_COOKIE = 'merchly_refresh';

/** Contract, section 2: HttpOnly; Secure; SameSite=Strict; Path=/api/auth. */
const OPTIONS: CookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/api/auth' };

export function readRefreshCookie(request: Request): string | undefined {
  const value = (request.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  // cookie-parser turns values starting with "j:" into objects.
  return typeof value === 'string' ? value : undefined;
}

export function writeRefreshCookie(response: Response, token: { value: string; expiresAt: Date }): void {
  response.cookie(REFRESH_COOKIE, token.value, { ...OPTIONS, maxAge: token.expiresAt.getTime() - Date.now() });
}

export function clearRefreshCookie(response: Response): void {
  response.clearCookie(REFRESH_COOKIE, OPTIONS);
}
