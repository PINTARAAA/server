import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import { MessageResponseDto } from '../../common/dto/message-response.dto.js';
import { PublicUserDto } from '../../common/dto/public-user.dto.js';
import type { PublicUser } from '../../common/interfaces/public-user.interface.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import { MAX_IMAGE_UPLOAD_BYTES } from '../../common/upload/image-upload.util.js';
import { AuthService, REFRESH_TOKEN_COOKIE, type AuthResult, type UploadedAvatarFile } from './auth.service.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { AuthResponseDto } from './dto/auth-response.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { UpdateMeDto } from './dto/update-me.dto.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Register' })
  @ApiResponse({ status: 201, type: AuthResponseDto, description: 'Account created. Access token is returned and refresh token is set in a cookie' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Validation failed or email/phone is already registered' })
  @ApiResponse({ status: 429, type: ErrorResponseDto, description: 'Too many requests' })
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string; user: PublicUser }> {
    return this.respondWithSession(await this.authService.register(dto, req), res);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login' })
  @ApiResponse({ status: 200, type: AuthResponseDto, description: 'Login successful. Access token is returned and refresh token is set in a cookie' })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Invalid credentials or account is suspended' })
  @ApiResponse({ status: 429, type: ErrorResponseDto, description: 'Too many requests' })
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string; user: PublicUser }> {
    return this.respondWithSession(await this.authService.login(dto, req), res);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate token' })
  @ApiResponse({ status: 200, type: AuthResponseDto, description: 'New access token returned and refresh token rotated' })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Refresh token is invalid, expired, or revoked' })
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ accessToken: string; user: PublicUser }> {
    const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE] as string | undefined;
    return this.respondWithSession(await this.authService.refresh(refreshToken, req), res);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout' })
  @ApiResponse({ status: 200, type: MessageResponseDto, description: 'Session revoked and refresh_token cookie cleared' })
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<{ message: string }> {
    const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE] as string | undefined;
    await this.authService.logout(refreshToken);
    res.clearCookie(REFRESH_TOKEN_COOKIE, this.authService.clearRefreshCookieOptions());
    return { message: 'Logout berhasil' };
  }

  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Me' })
  @ApiResponse({ status: 200, type: PublicUserDto, description: 'Current account data' })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Invalid access token or session has ended' })
  @Get('me')
  getMe(@CurrentUser() user: AuthUser): Promise<PublicUser> {
    return this.authService.getMe(user.id);
  }

  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Update own profile' })
  @ApiResponse({ status: 200, type: PublicUserDto, description: 'Profile updated' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Validation failed' })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Invalid access token or session has ended' })
  @Patch('me')
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto): Promise<PublicUser> {
    return this.authService.updateMe(user.id, dto);
  }

  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Upload own profile photo' })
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
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Invalid access token or session has ended' })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('me/avatar')
  @UseInterceptors(
    FileInterceptor('photo', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_UPLOAD_BYTES, files: 1 },
    }),
  )
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file?: UploadedAvatarFile,
  ): Promise<PublicUser> {
    return this.authService.uploadAvatar(user.id, file);
  }

  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Delete own profile photo' })
  @ApiResponse({ status: 200, type: PublicUserDto, description: 'Profile photo deleted' })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Invalid access token or session has ended' })
  @Delete('me/avatar')
  deleteAvatar(@CurrentUser() user: AuthUser): Promise<PublicUser> {
    return this.authService.deleteAvatar(user.id);
  }

  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Get own profile photo' })
  @ApiResponse({ status: 200, description: 'Photo stream' })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Invalid access token or session has ended' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Profile photo not found' })
  @Get('me/avatar')
  async getAvatar(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } = await this.authService.getAvatar(user.id);
    res.set({
      'Content-Type': mimeType,
      'Cache-Control': 'private, max-age=300',
    });
    return new StreamableFile(stream);
  }

  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Change own password' })
  @ApiResponse({ status: 200, type: MessageResponseDto, description: 'Password updated and other sessions revoked' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Current password is incorrect or validation failed' })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'Invalid access token or session has ended' })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('me/change-password')
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    return this.authService.changePassword(user.id, user.familyId, dto);
  }

  @Public()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Forgot password' })
  @ApiResponse({ status: 200, type: MessageResponseDto, description: 'Generic response (does not reveal whether the email exists)' })
  @ApiResponse({ status: 429, type: ErrorResponseDto, description: 'Too many requests' })
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto): Promise<{ message: string }> {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password' })
  @ApiResponse({ status: 200, type: MessageResponseDto, description: 'Password updated and all sessions revoked' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Token is invalid or expired' })
  @ApiResponse({ status: 429, type: ErrorResponseDto, description: 'Too many requests' })
  @Post('reset-password')
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ message: string }> {
    const result = await this.authService.resetPassword(dto);
    res.clearCookie(REFRESH_TOKEN_COOKIE, this.authService.clearRefreshCookieOptions());
    return result;
  }

  private respondWithSession(result: AuthResult, res: Response): { accessToken: string; user: PublicUser } {
    res.cookie(REFRESH_TOKEN_COOKIE, result.refreshToken, this.authService.getRefreshCookieOptions());
    return { accessToken: result.accessToken, user: result.user };
  }
}
