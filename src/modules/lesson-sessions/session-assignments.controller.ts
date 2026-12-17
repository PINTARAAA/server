import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import { LessonSessionsService } from './lesson-sessions.service.js';
import { CreateSessionDto } from './dto/create-session.dto.js';
import { LessonSessionDto } from './dto/session-response.dto.js';

@ApiTags('sessions')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('assignments')
export class SessionAssignmentsController {
  constructor(private readonly lessonSessionsService: LessonSessionsService) {}

  @ApiOperation({ summary: 'Create a lesson session for an assignment' })
  @ApiParam({ name: 'assignmentId', format: 'uuid' })
  @ApiResponse({ status: 201, type: LessonSessionDto, description: 'Session created' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid request data' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Assignment belongs to another tutor' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Assignment not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Schedule conflict' })
  @Roles('ADMIN', 'TUTOR')
  @Post(':assignmentId/sessions')
  createSession(
    @CurrentUser() user: AuthUser,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() dto: CreateSessionDto,
  ): Promise<LessonSessionDto> {
    return this.lessonSessionsService.createSession(user, assignmentId, dto);
  }
}
