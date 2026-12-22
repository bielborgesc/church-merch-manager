import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

const TEST_DATABASE_SUFFIX = '_test';

/** Refuses any database not named "*_test", so tests never touch dev data. */
export function getTestDatabaseUrl(): URL {
  const value = process.env['TEST_DATABASE_URL'];
  if (!value) throw new Error('TEST_DATABASE_URL is not set. See backend/.env.example.');
  const url = new URL(value);
  if (!url.pathname.endsWith(TEST_DATABASE_SUFFIX)) {
    throw new Error(`TEST_DATABASE_URL must name a database ending in "${TEST_DATABASE_SUFFIX}".`);
  }
  return url;
}
