import { Injectable } from '@nestjs/common';
import { DomainError, notFound, ValidationError } from '../../../shared/domain/domain-error.js';
import { isAcceptablePassword, PASSWORD_LENGTH_MESSAGE } from '../domain/password-policy.js';
import type { Role } from '../domain/role.js';
import { endsSessions, removesLastAdmin, type User, type UserChanges } from '../domain/user.js';
import { PasswordHasher } from './ports/password-hasher.js';
import { UserRepository } from './ports/user-repository.js';

export interface NewUserInput {
  name: string;
  email: string;
  role: Role;
  password: string;
}

/** Only the admin creates and changes users: there is no open sign-up. */
@Injectable()
export class ManageUsersUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  list(): Promise<User[]> {
    return this.users.list();
  }

  async create(input: NewUserInput): Promise<User> {
    if (!isAcceptablePassword(input.password)) throw new ValidationError({ password: PASSWORD_LENGTH_MESSAGE });
    const created = await this.users.create({
      name: input.name,
      email: input.email,
      role: input.role,
      passwordHash: await this.hasher.hash(input.password),
    });
    if (!created) throw new DomainError('conflict', 'EMAIL_IN_USE', 'Já existe um usuário com este e-mail.');
    return created;
  }

  async update(id: string, changes: UserChanges): Promise<User> {
    if (changes.password !== undefined && !isAcceptablePassword(changes.password)) {
      throw new ValidationError({ password: PASSWORD_LENGTH_MESSAGE });
    }
    // Hash before the transaction: it is slow and needs no lock.
    const passwordHash = changes.password === undefined ? undefined : await this.hasher.hash(changes.password);

    return this.users.transaction(async (tx) => {
      const adminIds = await tx.lockActiveAdminIds();
      const target = await tx.findById(id);
      if (!target) throw notFound('Usuário não encontrado.');
      if (removesLastAdmin(target, changes, adminIds)) {
        throw new DomainError('unprocessable', 'LAST_ADMIN', 'É preciso manter pelo menos uma pessoa na administração.');
      }
      return tx.update(id, {
        name: changes.name,
        role: changes.role,
        active: changes.active,
        passwordHash,
        endSessions: endsSessions(target, changes),
      });
    });
  }
}
