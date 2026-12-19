import { ApiProperty } from '@nestjs/swagger';

export class StudentBillingReportItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  studentId!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  parentId!: string;

  @ApiProperty({ example: 'Siti Aminah' })
  parentName!: string;

  @ApiProperty({ example: 8 })
  sessionCount!: number;

  @ApiProperty({ example: 280000 })
  totalAmount!: number;

  @ApiProperty({ example: 80000 })
  totalInstitutionFee!: number;
}

export class StudentBillingReportResponseDto {
  @ApiProperty({ example: '2026-01-01', format: 'date' })
  from!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  to!: string;

  @ApiProperty({ type: [StudentBillingReportItemDto] })
  data!: StudentBillingReportItemDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}

export class MyBillingReportItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  studentId!: string;

  @ApiProperty({ example: 'Budi' })
  studentName!: string;

  @ApiProperty({ example: '/students/3f1c0a9e/avatar?v=1', nullable: true })
  studentAvatarUrl!: string | null;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  parentId!: string;

  @ApiProperty({ example: 'Siti Aminah' })
  parentName!: string;

  @ApiProperty({ example: 8 })
  sessionCount!: number;

  @ApiProperty({ example: 280000 })
  totalAmount!: number;
}

export class MyBillingReportResponseDto {
  @ApiProperty({ example: '2026-01-01', format: 'date' })
  from!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  to!: string;

  @ApiProperty({ type: [MyBillingReportItemDto] })
  data!: MyBillingReportItemDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}

export class TutorHonorReportItemDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  tutorId!: string;

  @ApiProperty({ example: 'Tutor Baru' })
  tutorName!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  tutorAvatarUrl!: string | null;

  @ApiProperty({ example: 12 })
  sessionCount!: number;

  @ApiProperty({ example: 300000 })
  totalTutorFee!: number;
}

export class TutorHonorReportResponseDto {
  @ApiProperty({ example: '2026-01-01', format: 'date' })
  from!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  to!: string;

  @ApiProperty({ type: [TutorHonorReportItemDto] })
  data!: TutorHonorReportItemDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
