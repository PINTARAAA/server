import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class UpdateSessionScheduleDto {
  @ApiPropertyOptional({ example: '2026-01-11', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  sessionDate?: string;

  @ApiPropertyOptional({ example: '16:00' })
  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, { message: 'startTime harus berformat HH:mm (00:00-23:59)' })
  startTime?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  subjectIds?: string[];
}
