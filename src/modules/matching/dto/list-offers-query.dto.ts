import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { ListQueryDto } from '../../../common/dto/list-query.dto.js';
import {
  offerStatusEnum,
  type OfferStatus,
} from '../../../infrastructure/database/schema/index.js';

export class ListOffersQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: offerStatusEnum.enumValues, example: 'PENDING' })
  @IsOptional()
  @IsIn(offerStatusEnum.enumValues)
  status?: OfferStatus;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  registrationId?: string;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  registrationSlotId?: string;
}
