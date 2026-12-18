import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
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
import { CreateLessonRequestDto } from '../dto/create-lesson-request.dto.js';
import {
  CounterOfferDto,
  LessonRequestOptionalNoteDto,
  LessonRequestRequiredNoteDto,
} from '../dto/lesson-request-action.dto.js';
import { ListLessonRequestsQueryDto } from '../dto/list-lesson-requests-query.dto.js';
import {
  LessonRequestDetailDto,
  LessonRequestListResponseDto,
} from '../dto/lesson-request-response.dto.js';
import { LessonRequestDecisionsService } from '../services/lesson-request-decisions.service.js';
import { LessonRequestsService } from '../services/lesson-requests.service.js';

@ApiTags('lesson-requests')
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
@Controller('lesson-requests')
export class LessonRequestsController {
  constructor(
    private readonly lessonRequestsService: LessonRequestsService,
    private readonly decisionsService: LessonRequestDecisionsService,
  ) {}

  @ApiOperation({ summary: 'Create a lesson request' })
  @ApiResponse({ status: 201, type: LessonRequestDetailDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'Validation error',
  })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description: 'Conflict with slot state, pending request, adjustment, or existing session',
  })
  @Roles('PARENT', 'TUTOR')
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateLessonRequestDto,
  ): Promise<LessonRequestDetailDto> {
    return this.lessonRequestsService.create(user, dto);
  }

  @ApiOperation({ summary: 'List lesson requests scoped to the caller' })
  @ApiResponse({ status: 200, type: LessonRequestListResponseDto })
  @Roles('ADMIN', 'PARENT', 'TUTOR')
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListLessonRequestsQueryDto,
  ): Promise<LessonRequestListResponseDto> {
    return this.lessonRequestsService.findAll(
      user,
      query,
    ) as Promise<LessonRequestListResponseDto>;
  }

  @ApiOperation({ summary: 'Get lesson request detail' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonRequestDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Request not found' })
  @Roles('ADMIN', 'PARENT', 'TUTOR')
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LessonRequestDetailDto> {
    return this.lessonRequestsService.findOne(user, id);
  }

  @ApiOperation({ summary: 'Accept a pending lesson request as active responder' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonRequestDetailDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Invalid status or conflict' })
  @Roles('PARENT', 'TUTOR')
  @Post(':id/accept')
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LessonRequestOptionalNoteDto,
  ): Promise<LessonRequestDetailDto> {
    return this.decisionsService.accept(user, id, dto);
  }

  @ApiOperation({ summary: 'Reject a pending lesson request' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonRequestDetailDto })
  @Roles('PARENT', 'TUTOR', 'ADMIN')
  @Post(':id/reject')
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LessonRequestRequiredNoteDto,
  ): Promise<LessonRequestDetailDto> {
    return this.decisionsService.reject(user, id, dto);
  }

  @ApiOperation({ summary: 'Submit a counter-offer as active responder' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonRequestDetailDto })
  @Roles('PARENT', 'TUTOR')
  @Post(':id/counter-offer')
  counterOffer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CounterOfferDto,
  ): Promise<LessonRequestDetailDto> {
    return this.lessonRequestsService.counterOffer(user, id, dto);
  }

  @ApiOperation({ summary: 'Cancel a pending lesson request as requester' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonRequestDetailDto })
  @Roles('PARENT', 'TUTOR')
  @Post(':id/cancel')
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LessonRequestOptionalNoteDto,
  ): Promise<LessonRequestDetailDto> {
    return this.lessonRequestsService.cancel(user, id, dto);
  }

  @ApiOperation({ summary: 'Approve a termination request (Admin)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonRequestDetailDto })
  @Roles('ADMIN')
  @Post(':id/approve')
  approve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LessonRequestOptionalNoteDto,
  ): Promise<LessonRequestDetailDto> {
    return this.decisionsService.approve(user, id, dto);
  }

  @ApiOperation({ summary: 'Revoke an approved schedule change or leave (Admin)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonRequestDetailDto })
  @Roles('ADMIN')
  @Post(':id/revoke')
  revoke(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LessonRequestRequiredNoteDto,
  ): Promise<LessonRequestDetailDto> {
    return this.decisionsService.revoke(user, id, dto);
  }
}
