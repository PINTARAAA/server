import { pgEnum } from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['ADMIN', 'TUTOR', 'PARENT']);

export const userStatusEnum = pgEnum('user_status', ['ACTIVE', 'SUSPENDED']);

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type UserStatus = (typeof userStatusEnum.enumValues)[number];
