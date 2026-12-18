import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class LessonRequestOptionalNoteDto {
  @ApiPropertyOptional({ example: 'Catatan', maxLength: 1000 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class LessonRequestRequiredNoteDto {
  @ApiProperty({ example: 'Alasan penolakan', minLength: 1, maxLength: 1000 })
  @Transform(trimString)
  @IsString()
  @Length(1, 1000)
  note!: string;
}

export class CounterOfferDto {
  @ApiPropertyOptional({ enum: ['TEMPORARY', 'PERMANENT'] })
  @IsOptional()
  @IsIn(['TEMPORARY', 'PERMANENT'])
  changeMode?: 'TEMPORARY' | 'PERMANENT';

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
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'newStartTime harus berformat HH:mm',
  })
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

  @ApiPropertyOptional({ enum: ['SHORTEN', 'CANCEL'] })
  @IsOptional()
  @IsIn(['SHORTEN', 'CANCEL'])
  action?: 'SHORTEN' | 'CANCEL';

  @ApiPropertyOptional({ example: '2026-03-11', format: 'date' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  newEndDate?: string;

  @ApiPropertyOptional({ example: 'Catatan counter-offer', maxLength: 1000 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  note?: string;
}
