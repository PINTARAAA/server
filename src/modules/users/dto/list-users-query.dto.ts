import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import type { UserRole, UserStatus } from '../../../infrastructure/database/schema/index.js';

export class ListUsersQueryDto {
  @ApiPropertyOptional({ enum: ['ADMIN', 'TUTOR', 'PARENT'], example: 'TUTOR' })
  @IsOptional()
  @IsIn(['ADMIN', 'TUTOR', 'PARENT'])
  role?: UserRole;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED'], example: 'ACTIVE' })
  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status?: UserStatus;

  @ApiPropertyOptional({ example: 1, minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
