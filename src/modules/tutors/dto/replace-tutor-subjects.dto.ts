import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsUUID, ValidateNested } from 'class-validator';

export class TutorSubjectInputDto {
  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsUUID()
  subjectId!: string;

  @ApiProperty({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsUUID()
  levelId!: string;
}

export class ReplaceTutorSubjectsDto {
  @ApiProperty({ type: [TutorSubjectInputDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TutorSubjectInputDto)
  subjects!: TutorSubjectInputDto[];
}
