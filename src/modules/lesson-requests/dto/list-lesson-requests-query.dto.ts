import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { ListQueryDto } from '../../../common/dto/list-query.dto.js';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';
import {
  lessonRequestStatusEnum,
  lessonRequestTypeEnum,
  type LessonRequestStatus,
  type LessonRequestType,
} from '../../../infrastructure/database/schema/index.js';

export class ListLessonRequestsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({
    enum: lessonRequestStatusEnum.enumValues,
    example: 'PENDING_RESPONSE',
  })
  @IsOptional()
  @IsIn(lessonRequestStatusEnum.enumValues)
  status?: LessonRequestStatus;

  @ApiPropertyOptional({
    enum: lessonRequestTypeEnum.enumValues,
    example: 'LEAVE',
  })
  @IsOptional()
  @IsIn(lessonRequestTypeEnum.enumValues)
  type?: LessonRequestType;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  scheduleSlotId?: string;

  @ApiPropertyOptional({ example: '2026-01-01', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  createdFrom?: string;

  @ApiPropertyOptional({ example: '2026-01-31', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  createdTo?: string;
}
