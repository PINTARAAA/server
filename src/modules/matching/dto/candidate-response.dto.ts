import { ApiProperty } from '@nestjs/swagger';

export class CandidateMatchedSubjectDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  subjectId!: string;

  @ApiProperty({ example: 'Matematika' })
  name!: string;
}

export class CandidateAvailabilitySlotDto {
  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  startTime!: string;

  @ApiProperty({ example: '18:00' })
  endTime!: string;
}

export class CandidateDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  tutorId!: string;

  @ApiProperty({ example: 'Tutor Baru' })
  name!: string;

  @ApiProperty({ example: '/users/3f1c0a9e/avatar?v=1', nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ example: 2.35, nullable: true, type: Number })
  distanceKm!: number | null;

  @ApiProperty({ type: [CandidateMatchedSubjectDto] })
  matchedSubjects!: CandidateMatchedSubjectDto[];

  @ApiProperty({ example: true })
  isAvailableForSlot!: boolean;

  @ApiProperty({ type: [CandidateAvailabilitySlotDto] })
  availability!: CandidateAvailabilitySlotDto[];
}

export class CandidateListResponseDto {
  @ApiProperty({ type: [CandidateDto] })
  data!: CandidateDto[];
}
