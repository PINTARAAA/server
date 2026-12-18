import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';

export const LESSON_REQUEST_TYPES = [
  'SCHEDULE_CHANGE',
  'LEAVE',
  'LEAVE_CHANGE',
  'TERMINATION',
] as const;

export const CHANGE_MODES = ['TEMPORARY', 'PERMANENT'] as const;
export const LEAVE_CHANGE_ACTIONS = ['SHORTEN', 'CANCEL'] as const;

export const HH_MM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateLessonRequestDto {
  @ApiProperty({ enum: LESSON_REQUEST_TYPES, example: 'SCHEDULE_CHANGE' })
  @IsIn(LESSON_REQUEST_TYPES)
  type!: (typeof LESSON_REQUEST_TYPES)[number];

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsUUID()
  scheduleSlotId!: string;

  @ApiPropertyOptional({ example: 'Alasan permohonan', maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({ enum: CHANGE_MODES, example: 'TEMPORARY' })
  @IsOptional()
  @IsIn(CHANGE_MODES)
  changeMode?: (typeof CHANGE_MODES)[number];

  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  newDayOfWeek?: number;

  @ApiPropertyOptional({ example: '17:00' })
  @IsOptional()
  @IsString()
  @Matches(HH_MM_PATTERN, { message: 'newStartTime harus berformat HH:mm' })
  newStartTime?: string;

  @ApiPropertyOptional({ example: '2026-03-02', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  effectiveFrom?: string;

  @ApiPropertyOptional({ example: '2026-03-15', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  effectiveTo?: string;

  @ApiPropertyOptional({ example: '2026-03-04', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-03-18', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  endDate?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  targetRequestId?: string;

  @ApiPropertyOptional({ enum: LEAVE_CHANGE_ACTIONS, example: 'SHORTEN' })
  @IsOptional()
  @IsIn(LEAVE_CHANGE_ACTIONS)
  action?: (typeof LEAVE_CHANGE_ACTIONS)[number];

  @ApiPropertyOptional({ example: '2026-03-11', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  newEndDate?: string;

  @ApiPropertyOptional({ example: '2026-03-11', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  effectiveDate?: string;
}
