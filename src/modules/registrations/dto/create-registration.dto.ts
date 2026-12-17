import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';
import { studentGenderEnum, type StudentGender } from '../../../infrastructure/database/schema/index.js';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class StudentDto {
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

export class ScheduleSlotDto {
  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  @IsInt()
  @Min(1)
  @Max(7)
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  @IsString()
  @Matches(TIME_PATTERN, { message: 'startTime harus berformat HH:mm (00:00-23:59)' })
  startTime!: string;

  @ApiProperty({ example: '16:30' })
  @IsString()
  @Matches(TIME_PATTERN, { message: 'endTime harus berformat HH:mm (00:00-23:59)' })
  endTime!: string;
}

export class CreateRegistrationDto {
  @ApiPropertyOptional({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    description: 'Wajib untuk ADMIN, diabaikan untuk PARENT',
  })
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiProperty({ type: StudentDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => StudentDto)
  student!: StudentDto;

  @ApiProperty({ example: 4, minimum: 1, maximum: 7 })
  @IsInt()
  @Min(1)
  @Max(7)
  sessionsPerWeek!: number;

  @ApiProperty({
    type: [String],
    example: ['3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  subjects!: string[];

  @ApiProperty({ type: [ScheduleSlotDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ScheduleSlotDto)
  scheduleSlots!: ScheduleSlotDto[];
}
