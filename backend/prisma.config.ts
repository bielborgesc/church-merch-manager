import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Read from process.env instead of Prisma's env() helper, which throws when the
  // variable is missing: `prisma generate` must work before .env exists.
  datasource: { url: process.env['DATABASE_URL'] ?? '' },
});
