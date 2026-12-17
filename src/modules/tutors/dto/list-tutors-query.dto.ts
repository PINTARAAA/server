import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { ListQueryDto } from '../../../common/dto/list-query.dto.js';
import {
  userStatusEnum,
  type UserStatus,
} from '../../../infrastructure/database/schema/index.js';

export class ListTutorsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: userStatusEnum.enumValues, example: 'ACTIVE' })
  @IsOptional()
  @IsIn(userStatusEnum.enumValues)
  status?: UserStatus;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  levelId?: string;
}
