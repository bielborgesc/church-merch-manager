import { useCallback, useState } from 'react';
import { ApiError } from '../api/client';

/** A new key per send intention (contract: Idempotency-Key header). */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // randomUUID only exists on HTTPS and localhost; a phone on the local network may open the app over HTTP.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * One key while the form is open, so a resend after a dropped connection does not save twice.
 * After a clear "no" from the server (4xx) nothing was saved, so the next try gets a fresh key:
 * the person may have changed the form in between.
 */
export function useIdempotencyKey() {
  const [key, setKey] = useState(newIdempotencyKey);
  const renew = useCallback(() => setKey(newIdempotencyKey()), []);
  const renewAfter = useCallback((error: unknown) => {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) setKey(newIdempotencyKey());
  }, []);
  return { key, renew, renewAfter };
}
