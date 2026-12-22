import type { Role } from '../api/types';

// Mirrors the permission matrix in docs/requisitos-v2.md (section 3).
// Hiding a button is only convenience: the backend enforces the same rules.

export type Permission =
  | 'orders:create'
  | 'items:change'
  | 'collection:view'
  | 'collection:message'
  | 'payments:register'
  | 'payments:void'
  | 'remittances:register'
  | 'remittances:void'
  | 'requests:review'
  | 'promises:change'
  | 'deliveries:register'
  | 'campaign:configure'
  | 'users:manage';

const PERMISSIONS: Record<Role, Permission[]> = {
  admin: [
    'orders:create',
    'items:change',
    'collection:view',
    'collection:message',
    'payments:register',
    'payments:void',
    'remittances:register',
    'remittances:void',
    'requests:review',
    'promises:change',
    'deliveries:register',
    'campaign:configure',
    'users:manage',
  ],
  secretary: [
    'orders:create',
    'items:change',
    'collection:view',
    'collection:message',
    'payments:register',
    'promises:change',
    'requests:review',
  ],
  treasurer: ['collection:view', 'collection:message', 'payments:register', 'payments:void', 'remittances:register', 'promises:change'],
  coordinator: ['deliveries:register'],
  viewer: ['collection:view'],
};

export function can(role: Role, permission: Permission): boolean {
  return PERMISSIONS[role].includes(permission);
}

export type Destination = 'orders' | 'collection' | 'delivery' | 'summary';

/** Up to four destinations per role, in the order they show in the navigation. "Mais" is always last. */
export const DESTINATIONS_BY_ROLE: Record<Role, Destination[]> = {
  admin: ['orders', 'collection', 'delivery', 'summary'],
  secretary: ['orders', 'collection', 'summary'],
  treasurer: ['collection', 'orders', 'summary'],
  coordinator: ['delivery', 'orders', 'summary'],
  viewer: ['orders', 'collection', 'summary'],
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administração',
  secretary: 'Secretaria',
  treasurer: 'Tesouraria',
  coordinator: 'Entrega',
  viewer: 'Somente leitura',
};
