import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import { parseBooleanQuery } from '../../../common/query/parse-boolean.js';

export class ListNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: true,
    description: 'Hanya tampilkan notifikasi yang belum dibaca',
  })
  @IsOptional()
  @Transform(parseBooleanQuery)
  @IsBoolean()
  unreadOnly?: boolean;
}
