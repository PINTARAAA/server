import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import type { UserStatus } from '../../../infrastructure/database/schema/index.js';

export class UpdateUserStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'], example: 'SUSPENDED' })
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status!: UserStatus;
}
