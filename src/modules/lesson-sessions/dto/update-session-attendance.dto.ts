import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const ATTENDANCE_STATUSES = ['COMPLETED', 'ABSENT', 'CANCELLED'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export class UpdateSessionAttendanceDto {
  @ApiProperty({ enum: ATTENDANCE_STATUSES, example: 'COMPLETED' })
  @IsIn(ATTENDANCE_STATUSES)
  status!: AttendanceStatus;
}
