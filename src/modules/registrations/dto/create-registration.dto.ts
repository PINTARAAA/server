import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { StudentProfileDto } from '../../students/dto/student-profile.dto.js';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ScheduleSlotDto {
  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  @IsInt()
  @Min(1)
  @Max(7)
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  @IsString()
  @Matches(TIME_PATTERN, {
    message: 'startTime harus berformat HH:mm (00:00-23:59)',
  })
  startTime!: string;

  @ApiProperty({
    type: [String],
    example: ['3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c'],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  subjectIds!: string[];
}

export class CreateRegistrationDto {
  @ApiPropertyOptional({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    description: 'Wajib untuk ADMIN, diabaikan untuk PARENT',
  })
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiPropertyOptional({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    description: 'Mode Anak Terdaftar: pilih siswa yang sudah ada',
  })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({
    type: StudentProfileDto,
    description: 'Mode Anak Baru: buat profil siswa baru',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => StudentProfileDto)
  student?: StudentProfileDto;

  @ApiProperty({ type: [ScheduleSlotDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => ScheduleSlotDto)
  scheduleSlots!: ScheduleSlotDto[];
}
