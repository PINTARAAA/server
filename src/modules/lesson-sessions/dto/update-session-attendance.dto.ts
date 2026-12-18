import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const ATTENDANCE_STATUSES = [
  'PENDING_VERIFICATION',
  'COMPLETED',
  'ABSENT',
  'CANCELLED',
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export class UpdateSessionAttendanceDto {
  @ApiProperty({ enum: ATTENDANCE_STATUSES, example: 'ABSENT' })
  @IsIn(ATTENDANCE_STATUSES)
  status!: AttendanceStatus;
}
