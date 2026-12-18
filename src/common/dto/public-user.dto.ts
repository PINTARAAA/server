import { ApiProperty } from '@nestjs/swagger';
import type { UserRole, UserStatus } from '../../infrastructure/database/schema/index.js';

export class PublicUserDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Wali Murid' })
  name!: string;

  @ApiProperty({ example: 'parent@example.com', nullable: true, type: String })
  email!: string | null;

  @ApiProperty({ example: '+628123456789', nullable: true, type: String })
  phone!: string | null;

  @ApiProperty({ enum: ['ADMIN', 'TUTOR', 'PARENT'], example: 'PARENT' })
  role!: UserRole;

  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'], example: 'ACTIVE' })
  status!: UserStatus;

  @ApiProperty({ example: '/users/3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c/avatar?v=1767225600000', nullable: true, type: String })
  avatarUrl!: string | null;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: Date;
}
