import type { users, UserRole, UserStatus } from '../../infrastructure/database/schema/index.js';

export interface PublicUser {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toPublicUser(row: typeof users.$inferSelect): PublicUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    status: row.status,
    avatarUrl: row.avatarKey
      ? `/users/${row.id}/avatar?v=${row.updatedAt.getTime()}`
      : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
