import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import {
  CreateSubjectDto,
  ListSubjectsQueryDto,
  UpdateSubjectDto,
} from '../dto/subject.dto.js';
import { SubjectDto, SubjectListResponseDto } from '../dto/subject-response.dto.js';
import { SubjectsService } from '../services/subjects.service.js';

@ApiTags('master-data')
@ApiBearerAuth('access-token')
@ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Access token is invalid or session has ended' })
@Controller('subjects')
export class SubjectsController {
  constructor(private readonly subjectsService: SubjectsService) {}

  @ApiOperation({ summary: 'List subjects' })
  @ApiResponse({ status: 200, type: SubjectListResponseDto })
  @Get()
  findAll(@Query() query: ListSubjectsQueryDto) {
    return this.subjectsService.findAll(query);
  }

  @ApiOperation({ summary: 'Get subject detail' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: SubjectDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Subject not found' })
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.subjectsService.findOne(id);
  }

  @ApiOperation({ summary: 'Create subject' })
  @ApiResponse({ status: 201, type: SubjectDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Subject code already exists' })
  @Roles('ADMIN')
  @Post()
  create(@Body() dto: CreateSubjectDto) {
    return this.subjectsService.create(dto);
  }

  @ApiOperation({ summary: 'Update subject' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: SubjectDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Subject or education level not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Removed subject-level relation is still in use' })
  @Roles('ADMIN')
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSubjectDto) {
    return this.subjectsService.update(id, dto);
  }
}
