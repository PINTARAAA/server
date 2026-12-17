import { ApiProperty } from '@nestjs/swagger';

export class SubjectLevelDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'SD' })
  code!: string;

  @ApiProperty({ example: 'Sekolah Dasar' })
  name!: string;
}

export class SubjectDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'MATEMATIKA' })
  code!: string;

  @ApiProperty({ example: 'Matematika' })
  name!: string;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ type: [String], example: ['3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c'] })
  levelIds!: string[];

  @ApiProperty({ type: SubjectLevelDto, isArray: true })
  levels!: SubjectLevelDto[];

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: Date;
}

export class SubjectListResponseDto {
  @ApiProperty({ type: SubjectDto, isArray: true })
  data!: SubjectDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
