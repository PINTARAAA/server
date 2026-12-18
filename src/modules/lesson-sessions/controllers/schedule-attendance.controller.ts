import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { LessonSessionsService } from '../services/lesson-sessions.service.js';
import type { UploadedPhotoFile } from '../services/lesson-sessions.service.js';
import { LessonSessionDto } from '../dto/session-response.dto.js';
import { SubmitAttendanceDto } from '../dto/submit-attendance.dto.js';
import { MAX_SESSION_PHOTO_BYTES } from '../session-photo.util.js';

@ApiTags('sessions')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('schedule-slots')
export class ScheduleAttendanceController {
  constructor(private readonly lessonSessionsService: LessonSessionsService) {}

  @ApiOperation({ summary: 'Record attendance for a weekly schedule slot' })
  @ApiParam({ name: 'scheduleSlotId', format: 'uuid' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['sessionDate', 'status'],
      properties: {
        sessionDate: { type: 'string', format: 'date' },
        status: { type: 'string', enum: ['PRESENT', 'ABSENT', 'CANCELLED'] },
        material: { type: 'string' },
        photo: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({ status: 201, type: LessonSessionDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid request data' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Schedule slot belongs to another tutor' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Schedule slot not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Session already recorded or schedule slot inactive' })
  @Roles('ADMIN', 'TUTOR')
  @Post(':scheduleSlotId/attendance')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_SESSION_PHOTO_BYTES, files: 1 },
    }),
  )
  submitAttendance(
    @CurrentUser() user: AuthUser,
    @Param('scheduleSlotId', ParseUUIDPipe) scheduleSlotId: string,
    @Body() dto: SubmitAttendanceDto,
    @UploadedFile() file?: UploadedPhotoFile,
  ): Promise<LessonSessionDto> {
    return this.lessonSessionsService.submitAttendance(
      user,
      scheduleSlotId,
      dto,
      file,
    );
  }
}
