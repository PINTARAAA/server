import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import { MessageResponseDto } from '../../common/dto/message-response.dto.js';
import { PublicUserDto } from '../../common/dto/public-user.dto.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { PublicUser } from '../../common/interfaces/public-user.interface.js';
import type { AvatarUploadFile } from '../../common/upload/avatar.util.js';
import { MAX_IMAGE_UPLOAD_BYTES } from '../../common/upload/image-upload.util.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import { ResetUserPasswordDto } from './dto/reset-user-password.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UpdateUserStatusDto } from './dto/update-user-status.dto.js';
import { UsersListResponseDto } from './dto/users-list-response.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@ApiBearerAuth('access-token')
@ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Access token is invalid or session has ended' })
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Admin role required' })
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create user' })
  @ApiResponse({ status: 201, type: PublicUserDto, description: 'Account created' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Email or phone number is required' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Email or phone number is already registered' })
  @Post()
  create(@Body() dto: CreateUserDto): Promise<PublicUser> {
    return this.usersService.create(dto);
  }

  @Roles('ADMIN')
  @ApiOperation({ summary: 'List users' })
  @ApiResponse({ status: 200, type: UsersListResponseDto, description: 'Accounts list with total, page, and limit' })
  @Get()
  findAll(@Query() query: ListUsersQueryDto) {
    return this.usersService.findAll(query);
  }

  @ApiOperation({ summary: 'Get user profile photo' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Photo stream' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Account or profile photo not found' })
  @Get(':id/avatar')
  async getAvatar(
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } = await this.usersService.getAvatar(id);
    res.set({
      'Content-Type': mimeType,
      'Cache-Control': 'private, max-age=300',
    });
    return new StreamableFile(stream);
  }

  @Roles('ADMIN')
  @ApiOperation({ summary: 'Get user' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicUserDto, description: 'Account details' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Account not found' })
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<PublicUser> {
    return this.usersService.findOne(id);
  }

  @Roles('ADMIN')
  @ApiOperation({ summary: 'Update user account' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicUserDto, description: 'Account updated' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid account data' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Account not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Email or phone number is already registered' })
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<PublicUser> {
    return this.usersService.update(id, dto);
  }

  @Roles('ADMIN')
  @ApiOperation({ summary: 'Upload user profile photo' })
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
  @ApiResponse({ status: 201, type: PublicUserDto, description: 'Profile photo uploaded' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid photo' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Account not found' })
  @Post(':id/avatar')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES, files: 1 },
    }),
  )
  uploadAvatar(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file?: AvatarUploadFile,
  ): Promise<PublicUser> {
    return this.usersService.uploadAvatar(id, file);
  }

  @Roles('ADMIN')
  @ApiOperation({ summary: 'Delete user profile photo' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicUserDto, description: 'Profile photo deleted' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Account not found' })
  @Delete(':id/avatar')
  deleteAvatar(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PublicUser> {
    return this.usersService.deleteAvatar(id);
  }

  @Roles('ADMIN')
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

  @Roles('ADMIN')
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
