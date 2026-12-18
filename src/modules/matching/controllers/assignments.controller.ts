import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { AssignmentsService } from '../services/assignments.service.js';
import { AssignmentListResponseDto } from '../dto/assignment-response.dto.js';
import { ListAssignmentsQueryDto } from '../dto/list-assignments-query.dto.js';

@ApiTags('assignments')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @ApiOperation({ summary: 'List student-tutor assignments' })
  @ApiResponse({ status: 200, type: AssignmentListResponseDto })
  @Roles('ADMIN', 'TUTOR')
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListAssignmentsQueryDto,
  ) {
    return this.assignmentsService.findAll(user, query);
  }
}
