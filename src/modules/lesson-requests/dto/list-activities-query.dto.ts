import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';
import {
  activityActionEnum,
  type ActivityAction,
} from '../../../infrastructure/database/schema/index.js';

export class ListActivitiesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  requestId?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  scheduleSlotId?: string;

  @ApiPropertyOptional({ enum: activityActionEnum.enumValues })
  @IsOptional()
  @IsIn(activityActionEnum.enumValues)
  action?: ActivityAction;

  @ApiPropertyOptional({ example: 'LESSON_REQUEST' })
  @IsOptional()
  @IsString()
  entityType?: string;

  @ApiPropertyOptional({ example: '2026-01-01', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  dateFrom?: string;

  @ApiPropertyOptional({ example: '2026-01-31', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  dateTo?: string;
}
