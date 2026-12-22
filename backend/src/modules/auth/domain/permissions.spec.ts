import { describe, expect, it } from 'vitest';
import { can, canChooseAnyBatch, type Permission } from './permissions.js';
import { ROLES, type Role } from './role.js';

// The matrix of docs/requisitos-v2.md, section 3, written as the table reads.
const EXPECTED: Record<Permission, Role[]> = {
  'people:edit': ['admin', 'secretary'],
  'orders:create': ['admin', 'secretary'],
  'items:change': ['admin', 'secretary'],
  'payments:register': ['admin', 'secretary', 'treasurer'],
  'payments:void': ['admin', 'treasurer'],
  'promises:change': ['admin', 'secretary', 'treasurer'],
  'deliveries:register': ['admin', 'coordinator'],
  'remittances:register': ['admin', 'treasurer'],
  'remittances:void': ['admin'],
  'requests:review': ['admin', 'secretary'],
  'campaign:configure': ['admin'],
  'users:manage': ['admin'],
};

describe('permission matrix', () => {
  for (const [permission, allowed] of Object.entries(EXPECTED) as [Permission, Role[]][]) {
    for (const role of ROLES) {
      const expected = allowed.includes(role);
      it(`${role} ${expected ? 'can' : 'cannot'} ${permission}`, () => {
        expect(can(role, permission)).toBe(expected);
      });
    }
  }

  it('lets the viewer change nothing', () => {
    expect(Object.keys(EXPECTED).some((permission) => can('viewer', permission as Permission))).toBe(false);
  });

  it('lets only the admin pick a batch out of its period', () => {
    expect(ROLES.filter(canChooseAnyBatch)).toEqual(['admin']);
  });
});
