import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { StudentProfileDto } from './student-profile.dto.js';

export class CreateStudentDto extends StudentProfileDto {
  @ApiPropertyOptional({
    example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
    description: 'Wajib untuk ADMIN, diabaikan untuk PARENT',
  })
  @IsOptional()
  @IsUUID()
  parentId?: string;
}
