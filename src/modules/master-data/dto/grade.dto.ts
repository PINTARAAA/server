import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Length } from 'class-validator';
import { parseBooleanQuery } from '../../../common/query/parse-boolean.js';

const trimString = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ListEducationLevelsQueryDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @Transform(parseBooleanQuery)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  @Transform(parseBooleanQuery)
  @IsBoolean()
  includeGrades?: boolean;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  @Transform(parseBooleanQuery)
  @IsBoolean()
  includeActiveTariff?: boolean;
}

export class CreateGradeDto {
  @ApiProperty({ example: 'Kelas 1' })
  @Transform(trimString)
  @IsString()
  @Length(1, 32)
  name!: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class UpdateGradeDto {
  @ApiPropertyOptional({ example: 'Kelas 1' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Length(1, 32)
  name?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
