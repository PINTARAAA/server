import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import {
  CreateEducationLevelTariffDto,
  EffectiveTariffQueryDto,
  UpdateEducationLevelTariffDto,
} from '../dto/education-level-tariff.dto.js';
import {
  EducationLevelTariffDto,
  EducationLevelTariffListResponseDto,
} from '../dto/education-level-tariff-response.dto.js';
import { EducationLevelTariffsService } from '../services/education-level-tariffs.service.js';

@ApiTags('master-data')
@ApiBearerAuth('access-token')
@ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Access token is invalid or session has ended' })
@Controller()
export class EducationLevelTariffsController {
  constructor(private readonly tariffsService: EducationLevelTariffsService) {}

  @ApiOperation({ summary: 'List tariff history of an education level' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: EducationLevelTariffListResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level not found' })
  @Get('education-levels/:id/tariffs')
  findAll(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationQueryDto) {
    return this.tariffsService.findAll(id, query);
  }

  @ApiOperation({ summary: 'Create tariff for an education level' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 201, type: EducationLevelTariffDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Tariff effective date already exists' })
  @Roles('ADMIN')
  @Post('education-levels/:id/tariffs')
  create(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateEducationLevelTariffDto,
  ) {
    return this.tariffsService.create(id, dto);
  }

  @ApiOperation({ summary: 'Get effective tariff on a date' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: EducationLevelTariffDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Education level or effective tariff not found' })
  @Get('education-levels/:id/tariff')
  findEffective(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: EffectiveTariffQueryDto,
  ) {
    return this.tariffsService.findEffective(id, query.date);
  }

  @ApiOperation({ summary: 'Update an unreferenced tariff' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: EducationLevelTariffDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Tariff not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Tariff is already referenced by lesson sessions' })
  @Roles('ADMIN')
  @Patch('education-level-tariffs/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEducationLevelTariffDto,
  ) {
    return this.tariffsService.update(id, dto);
  }
}
