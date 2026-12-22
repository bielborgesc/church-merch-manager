import { Logger } from '@nestjs/common';
import { AntiBotVerifier } from '../application/ports/anti-bot-verifier.js';

export const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 5000;
/** Cloudflare caps tokens at 2048 characters. */
const MAX_TOKEN_LENGTH = 2048;

/**
 * Cloudflare Turnstile (RN-38), checked on the server with the secret key. Without
 * keys the check is off. When Cloudflare cannot be reached, the send is refused:
 * the person can try again, and the page never opens a door for scripts.
 */
export class TurnstileVerifier extends AntiBotVerifier {
  readonly siteKey: string | null;
  private readonly logger = new Logger(TurnstileVerifier.name);

  constructor(
    siteKey: string | undefined,
    private readonly secret: string | undefined,
    private readonly fetcher: typeof fetch = fetch,
  ) {
    super();
    this.siteKey = siteKey && secret ? siteKey : null;
  }

  async verify(token: string | null, clientIp: string): Promise<boolean> {
    if (!this.siteKey || !this.secret) return true;
    if (!token || token.length > MAX_TOKEN_LENGTH) return false;
    try {
      const response = await this.fetcher(TURNSTILE_VERIFY_URL, {
        method: 'POST',
        body: new URLSearchParams({ secret: this.secret, response: token, remoteip: clientIp }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) return false;
      const result = (await response.json()) as { success?: unknown };
      return result.success === true;
    } catch (error) {
      // No token, secret or IP in the log.
      this.logger.warn(`Turnstile check failed: ${error instanceof Error ? error.name : 'unknown error'}`);
      return false;
    }
  }
}
