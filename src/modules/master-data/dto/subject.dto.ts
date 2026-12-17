import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';
import { ListQueryDto } from '../../../common/dto/list-query.dto.js';
import { parseBooleanQuery } from '../../../common/query/parse-boolean.js';

const normalizeCode = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const trimString = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ListSubjectsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  levelId?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @Transform(parseBooleanQuery)
  @IsBoolean()
  isActive?: boolean;
}

export class CreateSubjectDto {
  @ApiProperty({ example: 'MATEMATIKA' })
  @Transform(normalizeCode)
  @IsString()
  @Matches(/^[A-Z0-9_]{2,32}$/, {
    message: 'code harus 2-32 karakter berupa huruf besar, angka, atau underscore',
  })
  code!: string;

  @ApiProperty({ example: 'Matematika' })
  @Transform(trimString)
  @IsString()
  @Length(1, 120)
  name!: string;

  @ApiProperty({ type: [String], example: ['3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  levelIds!: string[];

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSubjectDto {
  @ApiPropertyOptional({ example: 'Matematika' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Length(1, 120)
  name?: string;

  @ApiPropertyOptional({ type: [String], example: ['3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c'] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  levelIds?: string[];

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
