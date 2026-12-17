import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../infrastructure/database/schema/index.js';
import { ROLES_KEY } from '../auth.constants.js';

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
