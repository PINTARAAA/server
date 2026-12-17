import type { UserRole, UserStatus } from '../../infrastructure/database/schema/index.js';

export interface AuthUser {
  id: string;
  role: UserRole;
  status: UserStatus;
  familyId: string;
  tokenVersion: number;
}
