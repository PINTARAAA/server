import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { ListQueryDto } from '../../../common/dto/list-query.dto.js';
import { IsDateOnly } from '../../../common/validators/is-date-only.validator.js';
import type {
  InvoiceStatus,
  TutorPayoutStatus,
} from '../../../infrastructure/database/schema/index.js';

const PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export class PeriodQueryDto {
  @ApiProperty({ example: '2026-01' })
  @IsString()
  @Matches(PERIOD_REGEX, { message: 'period harus berformat YYYY-MM' })
  period!: string;
}

export class CreatePayoutRunDto {
  @ApiProperty({ example: '2026-01' })
  @IsString()
  @Matches(PERIOD_REGEX, { message: 'period harus berformat YYYY-MM' })
  period!: string;
}

export class CreateBillingRunDto {
  @ApiProperty({ example: '2026-01' })
  @IsString()
  @Matches(PERIOD_REGEX, { message: 'period harus berformat YYYY-MM' })
  period!: string;

  @ApiPropertyOptional({
    example: '2026-01-31',
    format: 'date',
    description: 'Default hari terakhir bulan saat invoice diterbitkan',
  })
  @IsOptional()
  @IsString()
  @IsDateOnly()
  dueDate?: string;
}

export class ListInvoicesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: '2026-01' })
  @IsOptional()
  @IsString()
  @Matches(PERIOD_REGEX, { message: 'period harus berformat YYYY-MM' })
  period?: string;

  @ApiPropertyOptional({ enum: ['ISSUED', 'PAID'] })
  @IsOptional()
  @IsIn(['ISSUED', 'PAID'])
  status?: InvoiceStatus;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  parentId?: string;
}

export class MyInvoicesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: '2026-01' })
  @IsOptional()
  @IsString()
  @Matches(PERIOD_REGEX, { message: 'period harus berformat YYYY-MM' })
  period?: string;

  @ApiPropertyOptional({ enum: ['ISSUED', 'PAID'] })
  @IsOptional()
  @IsIn(['ISSUED', 'PAID'])
  status?: InvoiceStatus;
}

export class ListTutorPayoutsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: '2026-01' })
  @IsOptional()
  @IsString()
  @Matches(PERIOD_REGEX, { message: 'period harus berformat YYYY-MM' })
  period?: string;

  @ApiPropertyOptional({ enum: ['ISSUED', 'PAID'] })
  @IsOptional()
  @IsIn(['ISSUED', 'PAID'])
  status?: TutorPayoutStatus;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  tutorId?: string;
}

export class MyTutorPayoutsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: '2026-01' })
  @IsOptional()
  @IsString()
  @Matches(PERIOD_REGEX, { message: 'period harus berformat YYYY-MM' })
  period?: string;

  @ApiPropertyOptional({ enum: ['ISSUED', 'PAID'] })
  @IsOptional()
  @IsIn(['ISSUED', 'PAID'])
  status?: TutorPayoutStatus;
}
