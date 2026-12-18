import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { LessonSchedulesService } from '../services/lesson-schedules.service.js';
import { LessonScheduleDto } from '../dto/lesson-schedule.dto.js';

@ApiTags('sessions')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('assignments')
export class SessionScheduleController {
  constructor(private readonly lessonSchedulesService: LessonSchedulesService) {}

  @ApiOperation({ summary: 'Get weekly recurring schedule for an assignment' })
  @ApiParam({ name: 'assignmentId', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonScheduleDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Assignment belongs to another tutor' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Assignment not found' })
  @Roles('ADMIN', 'TUTOR')
  @Get(':assignmentId/schedule')
  getSchedule(
    @CurrentUser() user: AuthUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
  ): Promise<LessonScheduleDto | null> {
    return this.lessonSchedulesService.getForAssignment(user, assignmentId);
  }
}
