import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Client, escapeIdentifier } from 'pg';
import { getTestDatabaseUrl } from './test-database-url.js';

const run = promisify(execFile);

/** Creates the test database if needed and applies every migration to it. */
export default async function setup(): Promise<void> {
  const url = getTestDatabaseUrl();
  const maintenance = new URL(url);
  maintenance.pathname = '/postgres';
  const client = new Client({ connectionString: maintenance.href });
  await client.connect();
  try {
    const databaseName = url.pathname.slice(1);
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [databaseName]);
    if (rowCount === 0) await client.query(`CREATE DATABASE ${escapeIdentifier(databaseName)}`);
  } finally {
    await client.end();
  }
  await run('npx', ['prisma', 'migrate', 'deploy'], { env: { ...process.env, DATABASE_URL: url.href } });
}
