import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';
import { studentGenderEnum, type StudentGender } from '../../../infrastructure/database/schema/index.js';
import { ScheduleSlotDto } from './create-registration.dto.js';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class UpdateStudentDto {
  @ApiPropertyOptional({ example: 'Budi' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Length(2, 120)
  name?: string;

  @ApiPropertyOptional({ enum: studentGenderEnum.enumValues, example: 'MALE' })
  @IsOptional()
  @IsIn(studentGenderEnum.enumValues)
  gender?: StudentGender;

  @ApiPropertyOptional({ example: '2012-05-10' })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  birthDate?: string;

  @ApiPropertyOptional({ example: 'SMPN 1' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Length(1, 160)
  schoolName?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;

  @ApiPropertyOptional({ example: 'Jl. Merdeka No. 1' })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  address?: string;

  @ApiPropertyOptional({ example: -7.123456, minimum: -90, maximum: 90 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ example: 110.123456, minimum: -180, maximum: 180 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ example: 'Catatan identitas', nullable: true })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  identityNotes?: string | null;
}

export class UpdateRegistrationDto {
  @ApiPropertyOptional({ type: UpdateStudentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateStudentDto)
  student?: UpdateStudentDto;

  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 7 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  sessionsPerWeek?: number;

  @ApiPropertyOptional({
    type: [String],
    example: ['3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  subjects?: string[];

  @ApiPropertyOptional({ type: [ScheduleSlotDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ScheduleSlotDto)
  scheduleSlots?: ScheduleSlotDto[];
}
