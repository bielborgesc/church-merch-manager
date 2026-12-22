import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getTestDatabaseUrl } from './test-database-url.js';

process.env['NODE_ENV'] = 'test';
process.env['DATABASE_URL'] = getTestDatabaseUrl().href;
process.env['JWT_SECRET'] = randomBytes(48).toString('base64');
process.env['FRONTEND_URL'] = 'http://localhost:5173';
// A hidden folder on the way, like the usual ~/.local/share/merchly: serving files must still work.
process.env['UPLOAD_DIR'] = join(mkdtempSync(join(tmpdir(), 'merchly-test-')), '.uploads');
// Lets each test pick its own client address through X-Forwarded-For.
process.env['TRUST_PROXY_HOPS'] = '1';
