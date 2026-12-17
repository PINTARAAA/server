import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Min } from 'class-validator';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';

export class CreateEducationLevelTariffDto {
  @ApiProperty({ example: 35000 })
  @IsInt()
  @Min(1)
  pricePerSession!: number;

  @ApiProperty({ example: 25000 })
  @IsInt()
  @Min(0)
  tutorFee!: number;

  @ApiPropertyOptional({ example: 90, default: 90 })
  @IsOptional()
  @IsInt()
  @Min(1)
  sessionDurationMinutes?: number;

  @ApiProperty({ example: '2026-01-01' })
  @IsDateOnly()
  effectiveFrom!: string;
}

export class UpdateEducationLevelTariffDto {
  @ApiPropertyOptional({ example: 40000 })
  @IsOptional()
  @IsInt()
  @Min(1)
  pricePerSession?: number;

  @ApiPropertyOptional({ example: 30000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  tutorFee?: number;

  @ApiPropertyOptional({ example: 90 })
  @IsOptional()
  @IsInt()
  @Min(1)
  sessionDurationMinutes?: number;
}

export class EffectiveTariffQueryDto {
  @ApiProperty({ example: '2026-01-15' })
  @IsDateOnly()
  date!: string;
}
