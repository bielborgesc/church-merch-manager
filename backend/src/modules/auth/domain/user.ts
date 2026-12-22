import type { Role } from './role.js';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  sessionVersion: number;
}

export interface UserChanges {
  name?: string;
  role?: Role;
  active?: boolean;
  password?: string;
}

/**
 * The system must always keep one active admin, or nobody could manage users or the
 * campaign again.
 */
export function removesLastAdmin(target: User, changes: UserChanges, activeAdminIds: readonly string[]): boolean {
  const isActiveAdmin = target.role === 'admin' && target.active;
  if (!isActiveAdmin) return false;
  const staysActiveAdmin = (changes.role ?? target.role) === 'admin' && (changes.active ?? target.active);
  if (staysActiveAdmin) return false;
  return activeAdminIds.filter((id) => id !== target.id).length === 0;
}

/** A new password or a deactivation ends every open session of the user. */
export function endsSessions(target: User, changes: UserChanges): boolean {
  return changes.password !== undefined || (changes.active === false && target.active);
}
