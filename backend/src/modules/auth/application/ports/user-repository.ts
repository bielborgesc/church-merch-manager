import type { Role } from '../../domain/role.js';
import type { User } from '../../domain/user.js';

export interface UserWithPassword extends User {
  passwordHash: string;
}

export interface NewUser {
  name: string;
  email: string;
  role: Role;
  passwordHash: string;
}

export interface StoredUserChanges {
  name?: string;
  role?: Role;
  active?: boolean;
  passwordHash?: string;
  /** Raises the session version and revokes every refresh token of the user. */
  endSessions: boolean;
}

/** Writes that must see a consistent set of admins run inside this. */
export interface UsersTransaction {
  findById(id: string): Promise<User | null>;
  /** Locks the active admins until the transaction ends. */
  lockActiveAdminIds(): Promise<string[]>;
  update(id: string, changes: StoredUserChanges): Promise<User>;
}

export abstract class UserRepository {
  abstract findById(id: string): Promise<User | null>;

  abstract findByEmailWithPassword(email: string): Promise<UserWithPassword | null>;

  abstract list(): Promise<User[]>;

  /** Null when the e-mail is already taken. */
  abstract create(user: NewUser): Promise<User | null>;

  abstract countActiveAdmins(): Promise<number>;

  abstract transaction<T>(work: (tx: UsersTransaction) => Promise<T>): Promise<T>;
}
