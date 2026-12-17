import { ApiProperty } from '@nestjs/swagger';
import { PublicUserDto } from '../../../common/dto/public-user.dto.js';

export class UsersListResponseDto {
  @ApiProperty({ type: PublicUserDto, isArray: true })
  data!: PublicUserDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 1 })
  totalPages!: number;
}
