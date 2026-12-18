import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { ListActivitiesQueryDto } from '../dto/list-activities-query.dto.js';
import { ActivityLogListResponseDto } from '../dto/activity-log-response.dto.js';
import { ActivityLogsService } from '../services/activity-logs.service.js';

@ApiTags('activities')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({
  status: 403,
  type: ErrorResponseDto,
  description: 'Role is not allowed',
})
@Controller('activities')
export class ActivitiesController {
  constructor(private readonly activityLogsService: ActivityLogsService) {}

  @ApiOperation({ summary: 'List activity logs scoped to the caller' })
  @ApiResponse({ status: 200, type: ActivityLogListResponseDto })
  @Roles('ADMIN', 'PARENT', 'TUTOR')
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListActivitiesQueryDto,
  ): Promise<ActivityLogListResponseDto> {
    return this.activityLogsService.findAll(
      user,
      query,
    ) as Promise<ActivityLogListResponseDto>;
  }
}
