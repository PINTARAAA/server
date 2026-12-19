import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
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
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import type { AvatarUploadFile } from '../../common/upload/avatar.util.js';
import { MAX_IMAGE_UPLOAD_BYTES } from '../../common/upload/image-upload.util.js';
import { CreateStudentDto } from './dto/create-student.dto.js';
import { LevelChangeImpactDto } from './dto/level-change-impact.dto.js';
import { ListStudentsQueryDto } from './dto/list-students-query.dto.js';
import {
  StudentDetailDto,
  StudentListResponseDto,
} from './dto/student-response.dto.js';
import { UpdateStudentDto } from './dto/update-student.dto.js';
import { StudentsService } from './students.service.js';

@ApiTags('students')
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
@Roles('PARENT', 'ADMIN')
@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @ApiOperation({ summary: 'List students' })
  @ApiResponse({ status: 200, type: StudentListResponseDto })
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListStudentsQueryDto,
  ) {
    return this.studentsService.findAll(user, query);
  }

  @ApiOperation({ summary: 'Create student profile' })
  @ApiResponse({ status: 201, type: StudentDetailDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'Invalid request data',
  })
  @ApiResponse({
    status: 404,
    type: ErrorResponseDto,
    description: 'Grade or parent not found',
  })
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateStudentDto,
  ): Promise<StudentDetailDto> {
    return this.studentsService.create(user, dto);
  }

  @ApiOperation({ summary: 'Get student profile detail' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: StudentDetailDto })
  @ApiResponse({
    status: 404,
    type: ErrorResponseDto,
    description: 'Student not found',
  })
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StudentDetailDto> {
    return this.studentsService.findOne(user, id);
  }

  @ApiOperation({ summary: 'Get student profile photo' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Photo stream' })
  @ApiResponse({
    status: 404,
    type: ErrorResponseDto,
    description: 'Student or profile photo not found',
  })
  @Roles('ADMIN', 'PARENT', 'TUTOR')
  @Get(':id/avatar')
  async getAvatar(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } = await this.studentsService.getAvatar(user, id);
    res.set({
      'Content-Type': mimeType,
      'Cache-Control': 'private, max-age=300',
    });
    return new StreamableFile(stream);
  }

  @ApiOperation({ summary: 'Upload student profile photo' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['photo'],
      properties: {
        photo: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({ status: 201, type: StudentDetailDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'Invalid photo',
  })
  @Post(':id/avatar')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES, files: 1 },
    }),
  )
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: AvatarUploadFile,
  ): Promise<StudentDetailDto> {
    return this.studentsService.uploadAvatar(user, id, file);
  }

  @ApiOperation({ summary: 'Delete student profile photo' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: StudentDetailDto })
  @Delete(':id/avatar')
  deleteAvatar(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StudentDetailDto> {
    return this.studentsService.deleteAvatar(user, id);
  }

  @ApiOperation({ summary: 'Update student profile' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: StudentDetailDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'Invalid request data',
  })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description:
      'Parent cannot change level of student with verified registration',
  })
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStudentDto,
  ): Promise<StudentDetailDto> {
    return this.studentsService.update(user, id, dto);
  }

  @ApiOperation({ summary: 'Preview level change impact' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiQuery({ name: 'gradeId', format: 'uuid' })
  @ApiResponse({ status: 200, type: LevelChangeImpactDto })
  @Get(':id/level-change-impact')
  getLevelChangeImpact(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('gradeId', ParseUUIDPipe) gradeId: string,
  ): Promise<LevelChangeImpactDto> {
    return this.studentsService.getLevelChangeImpact(user, id, gradeId);
  }
}
