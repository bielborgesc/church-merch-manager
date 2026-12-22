import { isAbsolute } from 'node:path';
import { z } from 'zod';

/** 32 random bytes in base64 are 44 characters; HS256 needs at least that much. */
const MIN_JWT_SECRET_LENGTH = 43;
const MIN_DISTINCT_CHARACTERS = 12;
const GUESSABLE = /secret|segredo|senha|password|merchly|changeme|example|exemplo|1234|qwerty/i;

const jwtSecret = z
  .string()
  .min(MIN_JWT_SECRET_LENGTH, `must have ${MIN_JWT_SECRET_LENGTH}+ characters (openssl rand -base64 48)`)
  .refine((value) => new Set(value).size >= MIN_DISTINCT_CHARACTERS && !GUESSABLE.test(value), {
    message: 'looks like a placeholder; generate one with openssl rand -base64 48',
  });

const origin = z.url({ protocol: /^https?$/ }).refine((value) => new URL(value).origin === value.replace(/\/$/, ''), {
  message: 'must be an origin only, such as https://app.example.org',
});

/** An empty line in .env (KEY=) means "not set". */
const optionalText = z.preprocess((value) => (value === '' ? undefined : value), z.string().min(1).optional());

/** Contract, section 10: items one public order may have. */
const DEFAULT_SELF_ORDER_MAX_ITEMS = 20;
const MAX_ITEMS_CEILING = 30;
/** Public orders that may wait for confirmation at once (anti-flood). */
const DEFAULT_SELF_ORDER_MAX_PENDING = 300;

/** Only what the API needs. No secret has a default: a missing one stops the boot. */
const environmentSchema = z.object({
  /** Production unless told otherwise: forgetting it must not weaken anything. */
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  /** Reverse proxies whose X-Forwarded-For can be trusted, for the login rate limit. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\/\S+$/, 'must be a PostgreSQL URL'),
  JWT_SECRET: jwtSecret,
  FRONTEND_URL: origin.transform((value) => value.replace(/\/$/, '')),
  UPLOAD_DIR: z.string().refine(isAbsolute, 'must be an absolute path outside the repository'),
  SELF_ORDER_MAX_ITEMS: z.coerce.number().int().min(1).max(MAX_ITEMS_CEILING).default(DEFAULT_SELF_ORDER_MAX_ITEMS),
  SELF_ORDER_MAX_PENDING: z.coerce.number().int().min(1).max(100_000).default(DEFAULT_SELF_ORDER_MAX_PENDING),
  /** Cloudflare Turnstile on the public page (RN-38). Both or neither: without them it is off. */
  TURNSTILE_SITE_KEY: optionalText,
  TURNSTILE_SECRET: optionalText,
}).refine((environment) => !environment.TURNSTILE_SITE_KEY === !environment.TURNSTILE_SECRET, {
  path: ['TURNSTILE_SECRET'],
  message: 'and TURNSTILE_SITE_KEY go together: set both or neither',
});

export type Environment = z.infer<typeof environmentSchema>;

/** Stops the boot on bad configuration. Messages name the variable, never its value. */
export function validateEnvironment(variables: Record<string, unknown>): Environment {
  const result = environmentSchema.safeParse(variables);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => `${issue.path.join('.')} ${issue.message}`);
  throw new Error(`Invalid environment: ${problems.join('; ')}`);
}
