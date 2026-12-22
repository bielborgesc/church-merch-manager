import { Injectable } from '@nestjs/common';
import type { User as UserRow } from '../../../generated/prisma/client.js';
import { isUniqueViolation } from '../../../shared/prisma/errors.js';
import { PrismaService, type PrismaTransaction } from '../../../shared/prisma/prisma.service.js';
import type { User } from '../domain/user.js';
import {
  UserRepository,
  type NewUser,
  type StoredUserChanges,
  type UsersTransaction,
  type UserWithPassword,
} from '../application/ports/user-repository.js';

function toUser(row: UserRow): User {
  return { id: row.id, name: row.name, email: row.email, role: row.role, active: row.active, sessionVersion: row.sessionVersion };
}

@Injectable()
export class PrismaUserRepository extends UserRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(id: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    return row ? toUser(row) : null;
  }

  async findByEmailWithPassword(email: string): Promise<UserWithPassword | null> {
    const row = await this.prisma.user.findUnique({ where: { email } });
    return row ? { ...toUser(row), passwordHash: row.passwordHash } : null;
  }

  async list(): Promise<User[]> {
    const rows = await this.prisma.user.findMany({ orderBy: [{ active: 'desc' }, { name: 'asc' }] });
    return rows.map(toUser);
  }

  async create(user: NewUser): Promise<User | null> {
    try {
      return toUser(await this.prisma.user.create({ data: user }));
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  countActiveAdmins(): Promise<number> {
    return this.prisma.user.count({ where: { role: 'admin', active: true } });
  }

  transaction<T>(work: (tx: UsersTransaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(usersTransaction(tx)));
  }
}

function usersTransaction(tx: PrismaTransaction): UsersTransaction {
  return {
    async findById(id) {
      const row = await tx.user.findUnique({ where: { id } });
      return row ? toUser(row) : null;
    },

    async lockActiveAdminIds() {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM users WHERE role = 'admin' AND active ORDER BY id FOR UPDATE`;
      return rows.map((row) => row.id);
    },

    async update(id, { endSessions, ...changes }: StoredUserChanges) {
      const row = await tx.user.update({
        where: { id },
        data: { ...changes, ...(endSessions ? { sessionVersion: { increment: 1 } } : {}) },
      });
      if (endSessions) {
        await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      return toUser(row);
    },
  };
}
