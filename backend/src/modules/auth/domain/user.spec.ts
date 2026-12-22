import { describe, expect, it } from 'vitest';
import { endsSessions, removesLastAdmin, type User } from './user.js';

const admin: User = { id: 'a', name: 'Admin', email: 'admin@exemplo.org', role: 'admin', active: true, sessionVersion: 0 };

describe('removesLastAdmin', () => {
  it('refuses to demote or deactivate the only active admin', () => {
    expect(removesLastAdmin(admin, { role: 'viewer' }, ['a'])).toBe(true);
    expect(removesLastAdmin(admin, { active: false }, ['a'])).toBe(true);
  });

  it('allows it when another admin stays', () => {
    expect(removesLastAdmin(admin, { role: 'viewer' }, ['a', 'b'])).toBe(false);
  });

  it('ignores changes that keep the admin active', () => {
    expect(removesLastAdmin(admin, { name: 'Novo nome', password: 'x'.repeat(12) }, ['a'])).toBe(false);
  });

  it('ignores users that are not active admins', () => {
    expect(removesLastAdmin({ ...admin, role: 'secretary' }, { active: false }, [])).toBe(false);
  });
});

describe('endsSessions', () => {
  it('ends sessions on a new password or a deactivation', () => {
    expect(endsSessions(admin, { password: 'x'.repeat(12) })).toBe(true);
    expect(endsSessions(admin, { active: false })).toBe(true);
  });

  it('keeps sessions on a rename or role change', () => {
    expect(endsSessions(admin, { name: 'Outro', role: 'viewer' })).toBe(false);
  });
});
