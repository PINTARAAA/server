import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class TutorAvailabilitySlotDto {
  @ApiProperty({ example: 1, minimum: 1, maximum: 7 })
  @IsInt()
  @Min(1)
  @Max(7)
  dayOfWeek!: number;

  @ApiProperty({ example: '15:00' })
  @IsString()
  @Matches(TIME_PATTERN, { message: 'startTime harus berformat HH:mm (00:00-23:59)' })
  startTime!: string;

  @ApiProperty({ example: '18:00' })
  @IsString()
  @Matches(TIME_PATTERN, { message: 'endTime harus berformat HH:mm (00:00-23:59)' })
  endTime!: string;
}

export class ReplaceTutorAvailabilityDto {
  @ApiProperty({ type: [TutorAvailabilitySlotDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TutorAvailabilitySlotDto)
  slots!: TutorAvailabilitySlotDto[];
}
