import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { ListQueryDto } from '../../../common/dto/list-query.dto.js';
import {
  registrationStatusEnum,
  type RegistrationStatus,
} from '../../../infrastructure/database/schema/index.js';

export const registrationWorkflowStatuses = [
  'PENDING_VERIFICATION',
  'TUTOR_OFFERING',
  'COMPLETED',
  'REJECTED',
] as const;

export type RegistrationWorkflowStatus =
  (typeof registrationWorkflowStatuses)[number];

export class ListRegistrationsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: registrationStatusEnum.enumValues, example: 'PENDING' })
  @IsOptional()
  @IsIn(registrationStatusEnum.enumValues)
  status?: RegistrationStatus;

  @ApiPropertyOptional({
    enum: registrationWorkflowStatuses,
    example: 'TUTOR_OFFERING',
  })
  @IsOptional()
  @IsIn(registrationWorkflowStatuses)
  workflowStatus?: RegistrationWorkflowStatus;

  @ApiPropertyOptional({ example: '3f1c0a9e-8d8e-4f0a-9a3b-2d4e6f8a1b2c' })
  @IsOptional()
  @IsUUID()
  gradeId?: string;
}
