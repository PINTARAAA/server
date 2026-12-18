import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SESSION_RATING_COMMENT_MAX_LENGTH } from './verify-session.dto.js';

export class RateSessionDto {
  @ApiProperty({ minimum: 1, maximum: 5, example: 5 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({
    maxLength: SESSION_RATING_COMMENT_MAX_LENGTH,
    example: 'Tutor menjelaskan materi dengan baik.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(SESSION_RATING_COMMENT_MAX_LENGTH)
  comment?: string;
}
