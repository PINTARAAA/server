import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import { MessageResponseDto } from '../../common/dto/message-response.dto.js';
import { PublicUserDto } from '../../common/dto/public-user.dto.js';
import type { PublicUser } from '../../common/interfaces/public-user.interface.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import { AuthService, REFRESH_TOKEN_COOKIE, type AuthResult } from './auth.service.js';
import { AuthResponseDto } from './dto/auth-response.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';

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
