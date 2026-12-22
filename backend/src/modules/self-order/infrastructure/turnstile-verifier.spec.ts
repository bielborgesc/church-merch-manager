import { describe, expect, it, vi } from 'vitest';
import { TURNSTILE_VERIFY_URL, TurnstileVerifier } from './turnstile-verifier.js';

const answer = (body: unknown, ok = true) => Promise.resolve({ ok, json: () => Promise.resolve(body) } as Response);

describe('TurnstileVerifier', () => {
  it('is off without keys: no site key and every send passes', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const verifier = new TurnstileVerifier(undefined, undefined, fetcher);
    expect(verifier.siteKey).toBeNull();
    await expect(verifier.verify(null, '203.0.113.7')).resolves.toBe(true);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('asks Cloudflare with the secret, the token and the IP', async () => {
    const fetcher = vi.fn<typeof fetch>(() => answer({ success: true }));
    const verifier = new TurnstileVerifier('site-key', 'secret-key', fetcher);

    await expect(verifier.verify('token-1', '203.0.113.7')).resolves.toBe(true);

    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe(TURNSTILE_VERIFY_URL);
    const body = init?.body as URLSearchParams;
    expect(Object.fromEntries(body)).toEqual({ secret: 'secret-key', response: 'token-1', remoteip: '203.0.113.7' });
  });

  it('refuses a missing token without asking', async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(new TurnstileVerifier('site-key', 'secret-key', fetcher).verify(null, '203.0.113.7')).resolves.toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('refuses an invalid token and fails closed when Cloudflare cannot answer', async () => {
    await expect(new TurnstileVerifier('k', 's', () => answer({ success: false })).verify('t', 'ip')).resolves.toBe(false);
    await expect(new TurnstileVerifier('k', 's', () => answer({}, false)).verify('t', 'ip')).resolves.toBe(false);
    await expect(new TurnstileVerifier('k', 's', () => Promise.reject(new Error('offline'))).verify('t', 'ip')).resolves.toBe(false);
  });
});
