import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import {
  CreateEducationLevelDto,
  UpdateEducationLevelDto,
} from '../dto/education-level.dto.js';
import { EducationLevelDto } from '../dto/education-level-response.dto.js';
import { ListEducationLevelsQueryDto } from '../dto/grade.dto.js';
import { ReorderDto } from '../dto/reorder.dto.js';
import { EducationLevelsService } from '../services/education-levels.service.js';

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
