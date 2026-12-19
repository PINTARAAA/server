import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { EducationLevelTariffDto } from './education-level-tariff-response.dto.js';

export class GradeDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  levelId!: string;

  @ApiProperty({ example: 'Kelas 1' })
  name!: string;

  @ApiProperty({ example: 1 })
  sortOrder!: number;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: Date;
}

export class EducationLevelDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: 'SD' })
  code!: string;

  @ApiProperty({ example: 'Sekolah Dasar' })
  name!: string;

  @ApiProperty({
    example: 'Memperkuat kemampuan membaca, menulis, dan berhitung.',
    nullable: true,
    type: String,
  })
  description!: string | null;

  @ApiProperty({
    example: '/public/education-levels/3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c/thumbnail?v=1734567890000',
    nullable: true,
    type: String,
  })
  thumbnailUrl!: string | null;

  @ApiProperty({ example: 2 })
  sortOrder!: number;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  updatedAt!: Date;

  @ApiPropertyOptional({ type: GradeDto, isArray: true })
  grades?: GradeDto[];

  @ApiPropertyOptional({
    type: EducationLevelTariffDto,
    nullable: true,
    description: 'Tarif yang berlaku pada tanggal hari ini',
  })
  activeTariff?: EducationLevelTariffDto | null;
}
