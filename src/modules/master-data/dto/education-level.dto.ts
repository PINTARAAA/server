import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

const normalizeCode = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const trimString = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateEducationLevelDto {
  @ApiProperty({ example: 'SD' })
  @Transform(normalizeCode)
  @IsString()
  @Matches(/^[A-Z0-9_]{2,16}$/, {
    message: 'code harus 2-16 karakter berupa huruf besar, angka, atau underscore',
  })
  code!: string;

  @ApiProperty({ example: 'Sekolah Dasar' })
  @Transform(trimString)
  @IsString()
  @Length(1, 64)
  name!: string;

  @ApiPropertyOptional({ example: 'Memperkuat kemampuan membaca, menulis, dan berhitung.' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateEducationLevelDto {
  @ApiPropertyOptional({ example: 'Sekolah Dasar' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Length(1, 64)
  name?: string;

  @ApiPropertyOptional({ example: 'Memperkuat kemampuan membaca, menulis, dan berhitung.' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
