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
import { MAX_IMAGE_UPLOAD_BYTES } from '../../../common/upload/image-upload.util.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import {
  CreateEducationLevelDto,
  UpdateEducationLevelDto,
} from '../dto/education-level.dto.js';
import { EducationLevelDto } from '../dto/education-level-response.dto.js';
import { ListEducationLevelsQueryDto } from '../dto/grade.dto.js';
import { ReorderDto } from '../dto/reorder.dto.js';
import {
  EducationLevelsService,
  type UploadedThumbnailFile,
} from '../services/education-levels.service.js';

@ApiTags('master-data')
@ApiBearerAuth('access-token')
@ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Access token is invalid or session has ended' })
@Controller('education-levels')
export class EducationLevelsController {
  constructor(private readonly educationLevelsService: EducationLevelsService) {}

  @ApiOperation({ summary: 'List education levels' })
  @ApiResponse({ status: 200, type: EducationLevelDto, isArray: true })
  @Get()
  findAll(@Query() query: ListEducationLevelsQueryDto) {
    return this.educationLevelsService.findAll(query);
  }

  @ApiOperation({ summary: 'Create education level' })
  @ApiResponse({ status: 201, type: EducationLevelDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Level code already exists' })
  @Roles('ADMIN')
  @Post()
  create(@Body() dto: CreateEducationLevelDto) {
    return this.educationLevelsService.create(dto);
  }

  @ApiOperation({ summary: 'Reorder education levels' })
  @ApiResponse({ status: 200, type: EducationLevelDto, isArray: true })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid or duplicate ids' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level not found' })
  @Roles('ADMIN')
  @Patch('reorder')
  reorder(@Body() dto: ReorderDto) {
    return this.educationLevelsService.reorderLevels(dto);
  }

  @ApiOperation({ summary: 'Upload education level thumbnail' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['thumbnail'],
      properties: {
        thumbnail: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 201, type: EducationLevelDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid thumbnail' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level not found' })
  @Roles('ADMIN')
  @Post(':id/thumbnail')
  @UseInterceptors(
    FileInterceptor('thumbnail', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES, files: 1 },
    }),
  )
  uploadThumbnail(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: UploadedThumbnailFile,
  ) {
    return this.educationLevelsService.uploadThumbnail(id, file);
  }

  @ApiOperation({ summary: 'Delete education level thumbnail' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: EducationLevelDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level not found' })
  @Roles('ADMIN')
  @Delete(':id/thumbnail')
  deleteThumbnail(@Param('id', ParseUUIDPipe) id: string) {
    return this.educationLevelsService.deleteThumbnail(id);
  }

  @ApiOperation({ summary: 'Update education level' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: EducationLevelDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level not found' })
  @Roles('ADMIN')
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEducationLevelDto) {
    return this.educationLevelsService.update(id, dto);
  }
}
