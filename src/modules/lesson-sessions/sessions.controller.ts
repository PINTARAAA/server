import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import { LessonSessionsService } from './lesson-sessions.service.js';
import { ListSessionsQueryDto } from './dto/list-sessions-query.dto.js';
import { UpdateSessionAttendanceDto } from './dto/update-session-attendance.dto.js';
import { UpdateSessionScheduleDto } from './dto/update-session-schedule.dto.js';
import {
  LessonSessionDto,
  LessonSessionListResponseDto,
} from './dto/session-response.dto.js';

@ApiTags('sessions')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('sessions')
export class SessionsController {
  constructor(private readonly lessonSessionsService: LessonSessionsService) {}

  @ApiOperation({ summary: 'List lesson sessions' })
  @ApiResponse({ status: 200, type: LessonSessionListResponseDto })
  @Roles('ADMIN', 'TUTOR', 'PARENT')
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListSessionsQueryDto,
  ) {
    return this.lessonSessionsService.findAll(user, query);
  }

  @ApiOperation({ summary: 'Get lesson session detail' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonSessionDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Session belongs to another user' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Session not found' })
  @Roles('ADMIN', 'TUTOR', 'PARENT')
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LessonSessionDto> {
    return this.lessonSessionsService.findOne(user, id);
  }

  @ApiOperation({ summary: 'Reschedule a scheduled lesson session' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonSessionDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid request data' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Session belongs to another tutor' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Session not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Session is not scheduled or schedule conflict' })
  @Roles('ADMIN', 'TUTOR')
  @Patch(':id/schedule')
  updateSchedule(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSessionScheduleDto,
  ): Promise<LessonSessionDto> {
    return this.lessonSessionsService.updateSchedule(user, id, dto);
  }

  @ApiOperation({ summary: 'Update lesson session attendance' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonSessionDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid request data' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Session belongs to another tutor' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Session not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Tariff not found or terminal session cannot be changed by tutor' })
  @Roles('ADMIN', 'TUTOR')
  @Patch(':id/attendance')
  updateAttendance(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSessionAttendanceDto,
  ): Promise<LessonSessionDto> {
    return this.lessonSessionsService.updateAttendance(user, id, dto);
  }
}
