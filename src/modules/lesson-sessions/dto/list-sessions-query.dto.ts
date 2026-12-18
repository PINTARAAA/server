import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { ListQueryDto } from '../../../common/dto/list-query.dto.js';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';
import {
  lessonSessionStatusEnum,
  type LessonSessionStatus,
} from '../../../infrastructure/database/schema/index.js';

export const sessionVerificationStatusValues = [
  'PARENT_PENDING',
  'VERIFIED',
] as const;

export type SessionVerificationStatus =
  (typeof sessionVerificationStatusValues)[number];

export class ListSessionsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  scheduleSlotId?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  assignmentId?: string;

  @ApiPropertyOptional({
    enum: lessonSessionStatusEnum.enumValues,
    example: 'SCHEDULED',
  })
  @IsOptional()
  @IsIn(lessonSessionStatusEnum.enumValues)
  status?: LessonSessionStatus;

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

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  tutorId?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({
    enum: sessionVerificationStatusValues,
    example: 'PARENT_PENDING',
  })
  @IsOptional()
  @IsIn(sessionVerificationStatusValues)
  verificationStatus?: SessionVerificationStatus;
}
