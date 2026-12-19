import { ApiProperty } from '@nestjs/swagger';
import type { ActivityActorRole } from '../../../infrastructure/database/schema/index.js';

export class ActivityActorDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Admin' })
  name!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ enum: ['ADMIN', 'TUTOR', 'PARENT'], example: 'ADMIN' })
  role!: 'ADMIN' | 'TUTOR' | 'PARENT';
}

export class ActivityLogDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({
    type: ActivityActorDto,
    nullable: true,
    description: 'Null untuk aksi SYSTEM',
  })
  actor!: ActivityActorDto | null;

  @ApiProperty({
    enum: ['ADMIN', 'TUTOR', 'PARENT', 'SYSTEM'],
    example: 'PARENT',
  })
  actorRole!: ActivityActorRole;

  @ApiProperty({ example: 'REQUEST_CREATED' })
  action!: string;

  @ApiProperty({ example: 'LESSON_REQUEST' })
  entityType!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  entityId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  requestId!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  studentId!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c', nullable: true })
  scheduleSlotId!: string | null;

  @ApiProperty({ example: 'Wali Murid mengajukan cuti les' })
  summary!: string;

  @ApiProperty({ example: 'Alasan cuti', nullable: true })
  note!: string | null;

  @ApiProperty({ example: {}, type: Object })
  metadata!: Record<string, unknown>;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: string;
}

export class ActivityLogListResponseDto {
  @ApiProperty({ type: [ActivityLogDto] })
  data!: ActivityLogDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
