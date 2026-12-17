import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

export class ReorderDto {
  @ApiProperty({
    type: [String],
    example: [
      '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c',
      '7b2d1e4f-5a6c-4d8e-9f0a-1b2c3d4e5f6a',
    ],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  ids!: string[];
}
