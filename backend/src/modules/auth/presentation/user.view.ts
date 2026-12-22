import type { User } from '../domain/user.js';

export interface UserView {
  id: string;
  name: string;
  email: string;
  role: User['role'];
}

export function toUserView(user: User): UserView {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export function toManagedUserView(user: User): UserView & { active: boolean } {
  return { ...toUserView(user), active: user.active };
}
