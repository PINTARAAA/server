import { ApiProperty } from '@nestjs/swagger';

export class ScheduleSubjectDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'Matematika' })
  name!: string;
}

export class ScheduleSlotItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  scheduleId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  assignmentId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  registrationId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  registrationSlotId!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  startTime!: string;

  @ApiProperty({ example: '16:30' })
  endTime!: string;

  @ApiProperty({ type: [ScheduleSubjectDto] })
  subjects!: ScheduleSubjectDto[];

  @ApiProperty({
    example: {
      id: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
      name: 'Budi',
      address: 'Jl. Merdeka No. 1, Surabaya',
      gradeName: 'Kelas 7',
      levelName: 'Sekolah Menengah Pertama',
    },
  })
  student!: {
    id: string;
    name: string;
    address: string;
    gradeName: string;
    levelName: string;
  };

  @ApiProperty({
    example: {
      id: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
      name: 'Tutor Budi',
    },
  })
  tutor!: { id: string; name: string };

  @ApiProperty({ example: true })
  isActive!: boolean;
}

export class ScheduleListResponseDto {
  @ApiProperty({ type: [ScheduleSlotItemDto] })
  data!: ScheduleSlotItemDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
