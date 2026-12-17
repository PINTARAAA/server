import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import { CreateRegistrationDto } from './dto/create-registration.dto.js';
import { ListRegistrationsQueryDto } from './dto/list-registrations-query.dto.js';
import { RejectRegistrationDto } from './dto/reject-registration.dto.js';
import {
  RegistrationDetailDto,
  RegistrationListResponseDto,
} from './dto/registration-response.dto.js';
import { UpdateRegistrationDto } from './dto/update-registration.dto.js';
import { RegistrationsService } from './registrations.service.js';

@ApiTags('registrations')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Roles('PARENT', 'ADMIN')
@Controller('registrations')
export class RegistrationsController {
  constructor(private readonly registrationsService: RegistrationsService) {}

  @ApiOperation({ summary: 'Create student registration' })
  @ApiResponse({ status: 201, type: RegistrationDetailDto, description: 'Registration created' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid request data' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Grade, subject, or parent not found' })
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateRegistrationDto,
  ): Promise<RegistrationDetailDto> {
    return this.registrationsService.create(user, dto);
  }

  @ApiOperation({ summary: 'List student registrations' })
  @ApiResponse({ status: 200, type: RegistrationListResponseDto })
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListRegistrationsQueryDto,
  ) {
    return this.registrationsService.findAll(user, query);
  }

  @ApiOperation({ summary: 'Get student registration detail' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RegistrationDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Registration not found' })
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RegistrationDetailDto> {
    return this.registrationsService.findOne(user, id);
  }

  @ApiOperation({ summary: 'Update student registration' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RegistrationDetailDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid request data' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Registration not found' })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description: 'Parent cannot update a verified registration',
  })
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRegistrationDto,
  ): Promise<RegistrationDetailDto> {
    return this.registrationsService.update(user, id, dto);
  }

  @ApiOperation({ summary: 'Resubmit rejected registration' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RegistrationDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Registration not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Registration is not rejected' })
  @Post(':id/resubmit')
  resubmit(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RegistrationDetailDto> {
    return this.registrationsService.resubmit(user, id);
  }

  @ApiOperation({ summary: 'Verify pending registration' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RegistrationDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Registration not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Registration is not pending' })
  @Roles('ADMIN')
  @Post(':id/verify')
  verify(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RegistrationDetailDto> {
    return this.registrationsService.verify(user, id);
  }

  @ApiOperation({ summary: 'Reject pending registration' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RegistrationDetailDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid rejection reason' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Registration not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Registration is not pending' })
  @Roles('ADMIN')
  @Post(':id/reject')
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectRegistrationDto,
  ): Promise<RegistrationDetailDto> {
    return this.registrationsService.reject(user, id, dto);
  }
}
