import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';

export class StudentBillingReportQueryDto extends PaginationQueryDto {
  @ApiProperty({ example: '2026-01-01', format: 'date' })
  @IsString()
  @IsDateOnly()
  from!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  @IsString()
  @IsDateOnly()
  to!: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  studentId?: string;
}

export class TutorHonorReportQueryDto extends PaginationQueryDto {
  @ApiProperty({ example: '2026-01-01', format: 'date' })
  @IsString()
  @IsDateOnly()
  from!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  @IsString()
  @IsDateOnly()
  to!: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  tutorId?: string;
}

export class MyBillingReportQueryDto extends PaginationQueryDto {
  @ApiProperty({ example: '2026-01-01', format: 'date' })
  @IsString()
  @IsDateOnly()
  from!: string;

  @ApiProperty({ example: '2026-01-31', format: 'date' })
  @IsString()
  @IsDateOnly()
  to!: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  studentId?: string;
}
