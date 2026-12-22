import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { PasswordHasher } from '../../src/modules/auth/application/ports/password-hasher.js';
import type { Role } from '../../src/modules/auth/domain/role.js';
import { PrismaService } from '../../src/shared/prisma/prisma.service.js';
import { api } from './test-app.js';

export const TEST_PASSWORD = 'senha-de-teste-123';

/** Invented names only (RN-33). */
const NAMES: Record<Role, string> = {
  admin: 'Daniel Prado',
  secretary: 'Marta Ribeiro',
  treasurer: 'Jonas Freitas',
  coordinator: 'Paulo Mendes',
  viewer: 'Lia Campos',
};

export interface TestUser {
  id: string;
  email: string;
  token: string;
}

let hash: Promise<string> | undefined;

export async function createUser(app: NestExpressApplication, role: Role): Promise<TestUser> {
  hash ??= app.get(PasswordHasher).hash(TEST_PASSWORD);
  const email = `${role}-${randomUUID().slice(0, 8)}@exemplo.org`;
  const user = await app.get(PrismaService).user.create({
    data: { name: NAMES[role], email, role, passwordHash: await hash },
  });
  const login = await api(app)
    .post('/auth/login', { email, password: TEST_PASSWORD })
    .set('X-Forwarded-For', `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`)
    .expect(200);
  return { id: user.id, email, token: (login.body as { accessToken: string }).accessToken };
}

export type TeamUsers = Record<Role, TestUser>;

export async function createTeam(app: NestExpressApplication): Promise<TeamUsers> {
  return {
    admin: await createUser(app, 'admin'),
    secretary: await createUser(app, 'secretary'),
    treasurer: await createUser(app, 'treasurer'),
    coordinator: await createUser(app, 'coordinator'),
    viewer: await createUser(app, 'viewer'),
  };
}
