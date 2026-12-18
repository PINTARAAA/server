import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { LessonSessionsService } from '../services/lesson-sessions.service.js';
import { ListSessionsQueryDto } from '../dto/list-sessions-query.dto.js';
import { UpdateSessionAttendanceDto } from '../dto/update-session-attendance.dto.js';
import { VerifySessionDto } from '../dto/verify-session.dto.js';
import { RateSessionDto } from '../dto/rate-session.dto.js';
import {
  LessonSessionDto,
  LessonSessionListResponseDto,
  SessionFilterOptionsDto,
} from '../dto/session-response.dto.js';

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

  @ApiOperation({ summary: 'Get filter options for lesson sessions' })
  @ApiResponse({ status: 200, type: SessionFilterOptionsDto })
  @Roles('ADMIN', 'TUTOR', 'PARENT')
  @Get('filter-options')
  getFilterOptions(
    @CurrentUser() user: AuthUser,
  ): Promise<SessionFilterOptionsDto> {
    return this.lessonSessionsService.getFilterOptions(user);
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

  @ApiOperation({ summary: 'Get lesson session documentation photo' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Photo stream' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Session belongs to another user' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Session or photo not found' })
  @Roles('ADMIN', 'TUTOR', 'PARENT')
  @Get(':id/photo')
  async getPhoto(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } = await this.lessonSessionsService.getPhoto(user, id);
    res.set({
      'Content-Type': mimeType,
      'Cache-Control': 'private, max-age=300',
    });
    return new StreamableFile(stream);
  }

  @ApiOperation({ summary: 'Verify a pending lesson session as parent' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonSessionDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid rating or comment data' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Session belongs to another parent' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Session not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Session is not awaiting verification or tariff not found' })
  @Roles('PARENT')
  @Post(':id/verify')
  @HttpCode(200)
  verify(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerifySessionDto,
  ): Promise<LessonSessionDto> {
    return this.lessonSessionsService.verifySession(user, id, dto);
  }

  @ApiOperation({ summary: 'Rate or edit rating of a verified session as parent' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonSessionDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid rating or comment data' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Session belongs to another parent' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Session not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Session not verified, rating window expired, or edit limit reached' })
  @Roles('PARENT')
  @Patch(':id/rating')
  rateSession(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RateSessionDto,
  ): Promise<LessonSessionDto> {
    return this.lessonSessionsService.rateSession(user, id, dto);
  }

  @ApiOperation({ summary: 'Correct lesson session attendance (Admin)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LessonSessionDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid request data' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Session not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Tariff not found or verification incomplete' })
  @Roles('ADMIN')
  @Patch(':id/attendance')
  updateAttendance(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSessionAttendanceDto,
  ): Promise<LessonSessionDto> {
    return this.lessonSessionsService.updateAttendance(user, id, dto);
  }
}
