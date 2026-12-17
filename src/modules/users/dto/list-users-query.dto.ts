import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import type { UserRole, UserStatus } from '../../../infrastructure/database/schema/index.js';
import { ListQueryDto } from '../../../common/dto/list-query.dto.js';

export class ListUsersQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ['ADMIN', 'TUTOR', 'PARENT'], example: 'TUTOR' })
  @IsOptional()
  @IsIn(['ADMIN', 'TUTOR', 'PARENT'])
  role?: UserRole;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'SUSPENDED'], example: 'ACTIVE' })
  @IsOptional()
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status?: UserStatus;
}
