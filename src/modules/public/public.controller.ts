import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import { PublicLandingResponseDto } from './dto/public-landing-response.dto.js';
import { PublicService } from './public.service.js';

@ApiTags('public')
@Controller('public')
export class PublicController {
  constructor(private readonly publicService: PublicService) {}

  @Public()
  @Get('landing')
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  @ApiOperation({ summary: 'Get public landing page data' })
  @ApiResponse({ status: 200, type: PublicLandingResponseDto })
  getLanding(): Promise<PublicLandingResponseDto> {
    return this.publicService.getLanding();
  }

  @Public()
  @Get('education-levels/:levelId/thumbnail')
  @ApiOperation({ summary: 'Get public thumbnail of an education level' })
  @ApiParam({ name: 'levelId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Education level thumbnail stream' })
  @ApiResponse({
    status: 404,
    type: ErrorResponseDto,
    description: 'Education level or thumbnail not found',
  })
  async getEducationLevelThumbnail(
    @Param('levelId', ParseUUIDPipe) levelId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } =
      await this.publicService.getEducationLevelThumbnail(levelId);
    res.set({
      'Content-Type': mimeType,
      'Cache-Control': 'public, max-age=86400, immutable',
    });
    return new StreamableFile(stream);
  }

  @Public()
  @Get('tutors/:userId/avatar')
  @ApiOperation({ summary: 'Get public avatar of an active tutor' })
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Tutor avatar stream' })
  @ApiResponse({
    status: 404,
    type: ErrorResponseDto,
    description: 'Tutor or avatar not found',
  })
  async getTutorAvatar(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } =
      await this.publicService.getTutorAvatar(userId);
    res.set({
      'Content-Type': mimeType,
      'Cache-Control': 'public, max-age=86400, immutable',
    });
    return new StreamableFile(stream);
  }
}
