import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateSessionDto {
  @ApiProperty({ example: '2026-01-10', format: 'date' })
  @IsString()
  @IsDateOnly()
  sessionDate!: string;

  @ApiProperty({ example: '15:00' })
  @IsString()
  @Matches(TIME_PATTERN, { message: 'startTime harus berformat HH:mm (00:00-23:59)' })
  startTime!: string;

  @ApiProperty({
    type: [String],
    example: ['3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  subjectIds!: string[];
}
