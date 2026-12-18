import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateTutorProfileDto {
  @ApiPropertyOptional({ example: 'Tutor matematika untuk SMA', nullable: true })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  bio?: string | null;

  @ApiPropertyOptional({ example: 'S1 Pendidikan Matematika Universitas Surabaya', nullable: true })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  lastEducation?: string | null;

  @ApiPropertyOptional({ example: 'Jl. Merdeka No. 1', nullable: true })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  address?: string | null;

  @ApiPropertyOptional({ example: -7.123456, minimum: -90, maximum: 90, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiPropertyOptional({ example: 110.123456, minimum: -180, maximum: 180, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;
}
