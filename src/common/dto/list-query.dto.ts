import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import type { SortOrder } from '../query/list-query.js';
import { PaginationQueryDto } from './pagination-query.dto.js';

export class ListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: 'Ahmad',
    description: 'Pencarian teks pada kolom yang didukung endpoint',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    example: 'createdAt',
    description: 'Kolom pengurutan (daftar kolom valid tergantung endpoint)',
  })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc', example: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: SortOrder;
}
