import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import { CreateGradeDto, UpdateGradeDto } from '../dto/grade.dto.js';
import { GradeDto } from '../dto/education-level-response.dto.js';
import { ReorderDto } from '../dto/reorder.dto.js';
import { EducationLevelsService } from '../services/education-levels.service.js';

@ApiTags('master-data')
@ApiBearerAuth('access-token')
@ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Access token is invalid or session has ended' })
@Controller()
export class GradesController {
  constructor(private readonly educationLevelsService: EducationLevelsService) {}

  @ApiOperation({ summary: 'List grades of an education level' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: GradeDto, isArray: true })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level not found' })
  @Get('education-levels/:id/grades')
  findAll(@Param('id', ParseUUIDPipe) id: string) {
    return this.educationLevelsService.findGrades(id);
  }

  @ApiOperation({ summary: 'Create grade' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 201, type: GradeDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Grade name already exists in this level' })
  @Roles('ADMIN')
  @Post('education-levels/:id/grades')
  create(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateGradeDto) {
    return this.educationLevelsService.createGrade(id, dto);
  }

  @ApiOperation({ summary: 'Reorder grades of an education level' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: GradeDto, isArray: true })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid ids or grade belongs to another level' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level or grade not found' })
  @Roles('ADMIN')
  @Patch('education-levels/:id/grades/reorder')
  reorder(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReorderDto) {
    return this.educationLevelsService.reorderGrades(id, dto);
  }

  @ApiOperation({ summary: 'Update grade' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: GradeDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Grade not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Grade name already exists in this level' })
  @Roles('ADMIN')
  @Patch('grades/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGradeDto) {
    return this.educationLevelsService.updateGrade(id, dto);
  }
}
