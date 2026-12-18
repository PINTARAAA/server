import { ApiProperty } from '@nestjs/swagger';
import type { NotificationType } from '../../../infrastructure/database/schema/index.js';

export class NotificationDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({
    enum: [
      'LESSON_REQUEST_REMINDER',
      'INVOICE_DUE_SOON',
      'INVOICE_OVERDUE',
      'LESSON_REQUEST_CREATED',
      'LESSON_REQUEST_COUNTER_OFFERED',
      'LESSON_REQUEST_ACCEPTED',
      'LESSON_REQUEST_REJECTED',
      'LESSON_REQUEST_CANCELLED',
      'LESSON_REQUEST_ADMIN_APPROVED',
      'LESSON_REQUEST_ADMIN_REJECTED',
      'LESSON_REQUEST_REVOKED',
      'TUTOR_OFFER',
      'INVOICE_ISSUED',
      'SESSION_ATTENDANCE_VERIFICATION',
      'SESSION_REMINDER',
    ],
    example: 'LESSON_REQUEST_CREATED',
  })
  type!: NotificationType;

  @ApiProperty({ example: 'Permohonan perubahan jadwal baru' })
  title!: string;

  @ApiProperty({ example: 'Ibu Budi mengajukan permohonan perubahan jadwal untuk Budi.' })
  body!: string;

  @ApiProperty({
    example: '/dashboard/lesson-requests/3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    nullable: true,
  })
  linkPath!: string | null;

  @ApiProperty({ example: 'LESSON_REQUEST' })
  entityType!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  entityId!: string;

  @ApiProperty({ example: {}, type: Object })
  payload!: Record<string, unknown>;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', nullable: true })
  readAt!: string | null;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;
}

export class NotificationListResponseDto {
  @ApiProperty({ type: [NotificationDto] })
  data!: NotificationDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;

  @ApiProperty({ example: 3 })
  unreadCount!: number;
}

export class UnreadCountResponseDto {
  @ApiProperty({ example: 3 })
  unreadCount!: number;
}

export class MarkAllReadResponseDto {
  @ApiProperty({ example: 'Semua notifikasi ditandai sudah dibaca' })
  message!: string;

  @ApiProperty({ example: 3 })
  updated!: number;
}
