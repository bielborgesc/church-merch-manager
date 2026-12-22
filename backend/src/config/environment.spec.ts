import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { validateEnvironment } from './environment.js';

const valid = {
  DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5434/merchly',
  JWT_SECRET: randomBytes(48).toString('base64'),
  FRONTEND_URL: 'http://localhost:5173',
  UPLOAD_DIR: '/var/lib/merchly/uploads',
};

describe('validateEnvironment', () => {
  it('accepts a complete configuration and defaults to production', () => {
    const environment = validateEnvironment(valid);
    expect(environment.NODE_ENV).toBe('production');
    expect(environment.PORT).toBe(3000);
  });

  it.each(['DATABASE_URL', 'JWT_SECRET', 'FRONTEND_URL', 'UPLOAD_DIR'])('refuses to start without %s', (name) => {
    const variables: Record<string, string> = { ...valid };
    delete variables[name];
    expect(() => validateEnvironment(variables)).toThrow(name);
  });

  it.each(['short', 'change-me-change-me-change-me-change-me-change-me', 'a'.repeat(60)])(
    'refuses a weak JWT_SECRET (%s)',
    (secret) => {
      expect(() => validateEnvironment({ ...valid, JWT_SECRET: secret })).toThrow('JWT_SECRET');
    },
  );

  it('never prints the secret in the error', () => {
    const secret = 'x'.repeat(10);
    expect(() => validateEnvironment({ ...valid, JWT_SECRET: secret })).toThrow(/^(?!.*xxxxxxxxxx)/);
  });

  it('refuses a relative upload folder and a frontend URL with a path', () => {
    expect(() => validateEnvironment({ ...valid, UPLOAD_DIR: 'uploads' })).toThrow('UPLOAD_DIR');
    expect(() => validateEnvironment({ ...valid, FRONTEND_URL: 'http://localhost:5173/app' })).toThrow('FRONTEND_URL');
  });

  it('limits the public order to 20 items unless told otherwise', () => {
    expect(validateEnvironment(valid).SELF_ORDER_MAX_ITEMS).toBe(20);
    expect(validateEnvironment({ ...valid, SELF_ORDER_MAX_ITEMS: '10' }).SELF_ORDER_MAX_ITEMS).toBe(10);
    expect(() => validateEnvironment({ ...valid, SELF_ORDER_MAX_ITEMS: '0' })).toThrow('SELF_ORDER_MAX_ITEMS');
  });

  it('turns Turnstile on only with both keys, and treats empty ones as missing', () => {
    expect(validateEnvironment({ ...valid, TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET: '' }).TURNSTILE_SECRET).toBeUndefined();
    const on = validateEnvironment({ ...valid, TURNSTILE_SITE_KEY: 'site-key', TURNSTILE_SECRET: 'secret-key' });
    expect(on.TURNSTILE_SITE_KEY).toBe('site-key');
    expect(() => validateEnvironment({ ...valid, TURNSTILE_SITE_KEY: 'site-key' })).toThrow('TURNSTILE');
  });
});
