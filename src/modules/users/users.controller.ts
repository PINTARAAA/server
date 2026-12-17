import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import { MessageResponseDto } from '../../common/dto/message-response.dto.js';
import { PublicUserDto } from '../../common/dto/public-user.dto.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { PublicUser } from '../../common/interfaces/public-user.interface.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import { ResetUserPasswordDto } from './dto/reset-user-password.dto.js';
import { UpdateUserStatusDto } from './dto/update-user-status.dto.js';
import { UsersListResponseDto } from './dto/users-list-response.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@ApiBearerAuth('access-token')
@ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Access token is invalid or session has ended' })
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Admin role required' })
@Roles('ADMIN')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiOperation({ summary: 'Create user' })
  @ApiResponse({ status: 201, type: PublicUserDto, description: 'Account created' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Email or phone number is required' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Email or phone number is already registered' })
  @Post()
  create(@Body() dto: CreateUserDto): Promise<PublicUser> {
    return this.usersService.create(dto);
  }

  @ApiOperation({ summary: 'List users' })
  @ApiResponse({ status: 200, type: UsersListResponseDto, description: 'Accounts list with total, page, and limit' })
  @Get()
  findAll(@Query() query: ListUsersQueryDto) {
    return this.usersService.findAll(query);
  }

  @ApiOperation({ summary: 'Get user' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicUserDto, description: 'Account details' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Account not found' })
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<PublicUser> {
    return this.usersService.findOne(id);
  }

  @ApiOperation({ summary: 'Update status' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicUserDto, description: 'Account status updated' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Account not found' })
  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
  ): Promise<PublicUser> {
    return this.usersService.updateStatus(id, dto.status);
  }

  @ApiOperation({ summary: 'Reset password' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MessageResponseDto, description: 'Account password reset and all sessions revoked' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Account not found' })
  @Patch(':id/password')
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetUserPasswordDto,
  ): Promise<{ message: string }> {
    return this.usersService.resetPassword(id, dto.newPassword);
  }
}
