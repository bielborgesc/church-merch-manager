import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IDEMPOTENCY_KEY_HEADER } from './shared/http/idempotency-key.js';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Environment } from './config/environment.js';
import { AllExceptionsFilter } from './shared/http/all-exceptions.filter.js';
import { forbidCaching } from './shared/http/no-store.middleware.js';
import { REQUESTED_WITH_HEADER, requireRequestedWith } from './shared/http/requested-with.middleware.js';

const API_PREFIX = 'api';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;
const JSON_BODY_LIMIT = '100kb';

/** Global HTTP setup, shared by main.ts and the integration tests. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Environment, true>>(ConfigService);

  app.set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }));
  app.disable('x-powered-by');
  app.use(
    helmet({
      strictTransportSecurity: { maxAge: ONE_YEAR_SECONDS, includeSubDomains: false },
      // The API serves only JSON and the logo: nothing in it may run or be framed.
      // nginx adds the app's own policy only to the app's files, so there is one CSP.
      contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      // The logo is read by the frontend, which may run on another port or subdomain.
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.enableCors({
    origin: config.get('FRONTEND_URL', { infer: true }),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type', REQUESTED_WITH_HEADER, IDEMPOTENCY_KEY_HEADER],
    maxAge: 600,
  });
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.use(cookieParser());
  app.use(forbidCaching);
  app.use(requireRequestedWith);
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
}
