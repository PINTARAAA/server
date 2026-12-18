import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';
import {
  studentGenderEnum,
  type StudentGender,
} from '../../../infrastructure/database/schema/index.js';

export const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class StudentProfileDto {
  @ApiProperty({ example: 'Budi' })
  @Transform(trimString)
  @IsString()
  @Length(2, 120)
  name!: string;

  @ApiProperty({ enum: studentGenderEnum.enumValues, example: 'MALE' })
  @IsIn(studentGenderEnum.enumValues)
  gender!: StudentGender;

  @ApiProperty({ example: '2012-05-10' })
  @IsString()
  @IsDateOnly()
  birthDate!: string;

  @ApiProperty({ example: 'SMPN 1' })
  @Transform(trimString)
  @IsString()
  @Length(1, 160)
  schoolName!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsUUID()
  gradeId!: string;

  @ApiProperty({ example: 'Jl. Merdeka No. 1' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  address!: string;

  @ApiProperty({ example: -7.123456, minimum: -90, maximum: 90 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 110.123456, minimum: -180, maximum: 180 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiPropertyOptional({ example: 'Catatan identitas', nullable: true })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  identityNotes?: string | null;
}
