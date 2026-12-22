export const ROLES = ['admin', 'secretary', 'treasurer', 'coordinator', 'viewer'] as const;

export type Role = (typeof ROLES)[number];
