import { ApiProperty } from '@nestjs/swagger';

export class EducationLevelTariffDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  id!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  levelId!: string;

  @ApiProperty({ example: 35000 })
  pricePerSession!: number;

  @ApiProperty({ example: 25000 })
  tutorFee!: number;

  @ApiProperty({ example: 10000 })
  institutionFee!: number;

  @ApiProperty({ example: 90 })
  sessionDurationMinutes!: number;

  @ApiProperty({ example: '2026-01-01' })
  effectiveFrom!: string;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z', format: 'date-time' })
  createdAt!: Date;
}

export class EducationLevelTariffListResponseDto {
  @ApiProperty({ type: EducationLevelTariffDto, isArray: true })
  data!: EducationLevelTariffDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
