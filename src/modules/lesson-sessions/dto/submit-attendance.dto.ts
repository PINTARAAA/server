import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';

export const ATTENDANCE_OUTCOMES = ['PRESENT', 'ABSENT', 'CANCELLED'] as const;
export type AttendanceOutcome = (typeof ATTENDANCE_OUTCOMES)[number];

export class SubmitAttendanceDto {
  @ApiProperty({ example: '2026-01-10', format: 'date' })
  @IsString()
  @IsDateOnly()
  sessionDate!: string;

  @ApiProperty({
    enum: ATTENDANCE_OUTCOMES,
    example: 'PRESENT',
    description:
      'PRESENT creates a session awaiting verification by both tutor and parent',
  })
  @IsIn(ATTENDANCE_OUTCOMES)
  status!: AttendanceOutcome;

  @ApiPropertyOptional({
    example: 'Membahas persamaan kuadrat dan latihan soal.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  material?: string;
}
