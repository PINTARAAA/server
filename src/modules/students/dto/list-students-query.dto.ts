import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { ListQueryDto } from '../../../common/dto/list-query.dto.js';

export class ListStudentsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;

  @ApiPropertyOptional({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    description: 'Filter wali murid (hanya berlaku untuk ADMIN)',
  })
  @IsOptional()
  @IsUUID()
  parentId?: string;
}
