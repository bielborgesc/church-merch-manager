import type { Role } from './role.js';

/**
 * The permission matrix of docs/requisitos-v2.md, section 3 (RN-31). The frontend
 * hides buttons with a copy of it; only this one is a control.
 */
export type Permission =
  | 'people:edit'
  | 'orders:create'
  | 'items:change'
  | 'payments:register'
  | 'payments:void'
  | 'promises:change'
  | 'deliveries:register'
  | 'remittances:register'
  | 'remittances:void'
  | 'requests:review'
  | 'campaign:configure'
  | 'users:manage';

const PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: [
    'people:edit',
    'orders:create',
    'items:change',
    'payments:register',
    'payments:void',
    'promises:change',
    'deliveries:register',
    'remittances:register',
    'remittances:void',
    'requests:review',
    'campaign:configure',
    'users:manage',
  ],
  secretary: ['people:edit', 'orders:create', 'items:change', 'payments:register', 'promises:change', 'requests:review'],
  treasurer: ['payments:register', 'payments:void', 'promises:change', 'remittances:register'],
  coordinator: ['deliveries:register'],
  viewer: [],
};

export function can(role: Role, permission: Permission): boolean {
  return PERMISSIONS[role].includes(permission);
}

/** RN-03: only the admin places an order in a batch other than the current one. */
export function canChooseAnyBatch(role: Role): boolean {
  return role === 'admin';
}
