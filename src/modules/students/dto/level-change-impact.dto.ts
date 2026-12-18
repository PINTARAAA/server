import { ApiProperty } from '@nestjs/swagger';

export class LevelChangeImpactDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  currentGradeId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  currentLevelId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  newGradeId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  newLevelId!: string;

  @ApiProperty({ example: true })
  levelChanged!: boolean;

  @ApiProperty({ example: 3 })
  activeScheduleCount!: number;

  @ApiProperty({ example: 1 })
  pendingOfferCount!: number;

  @ApiProperty({ example: 0 })
  pendingRequestCount!: number;
}
