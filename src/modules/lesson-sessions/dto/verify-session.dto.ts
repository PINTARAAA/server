import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const SESSION_RATING_COMMENT_MAX_LENGTH = 500;

export class VerifySessionDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 5,
    example: 5,
    description: 'Rating opsional bintang 1-5',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @ApiPropertyOptional({
    maxLength: SESSION_RATING_COMMENT_MAX_LENGTH,
    example: 'Tutor menjelaskan materi dengan baik.',
    description: 'Pesan opsional, wajib disertai rating',
  })
  @IsOptional()
  @IsString()
  @MaxLength(SESSION_RATING_COMMENT_MAX_LENGTH)
  comment?: string;
}
