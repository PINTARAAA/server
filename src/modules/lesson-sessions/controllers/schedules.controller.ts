import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { LessonSchedulesService } from '../services/lesson-schedules.service.js';
import { ListSchedulesQueryDto } from '../dto/list-schedules-query.dto.js';
import {
  ScheduleDetailDto,
  ScheduleListResponseDto,
} from '../dto/schedule-response.dto.js';

@ApiTags('schedules')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('schedules')
export class SchedulesController {
  constructor(private readonly lessonSchedulesService: LessonSchedulesService) {}

  @ApiOperation({ summary: 'List active weekly recurring lesson schedule slots' })
  @ApiResponse({ status: 200, type: ScheduleListResponseDto })
  @Roles('ADMIN', 'TUTOR', 'PARENT')
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListSchedulesQueryDto,
  ) {
    return this.lessonSchedulesService.findAll(user, query);
  }

  @ApiOperation({ summary: 'Get weekly schedule slot detail with session statistics' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ScheduleDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Schedule slot belongs to another user' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Schedule slot not found' })
  @Roles('ADMIN', 'TUTOR', 'PARENT')
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.lessonSchedulesService.findOne(user, id);
  }
}
