import { Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { OffersService } from '../services/offers.service.js';
import { ListOffersQueryDto } from '../dto/list-offers-query.dto.js';
import {
  OfferListResponseDto,
  TutorOfferDetailDto,
} from '../dto/offer-response.dto.js';

@ApiTags('offers')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('offers')
export class OffersController {
  constructor(private readonly offersService: OffersService) {}

  @ApiOperation({ summary: 'List tutor offers' })
  @ApiResponse({ status: 200, type: OfferListResponseDto })
  @Roles('TUTOR', 'ADMIN')
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListOffersQueryDto,
  ) {
    return this.offersService.findAll(user, query);
  }

  @ApiOperation({ summary: 'Get tutor offer detail' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: TutorOfferDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Offer belongs to another tutor' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Offer not found' })
  @Roles('TUTOR', 'ADMIN')
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TutorOfferDetailDto> {
    return this.offersService.findOne(user, id);
  }

  @ApiOperation({ summary: 'Accept a pending tutor offer' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: TutorOfferDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Offer belongs to another tutor' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Offer not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Offer is not pending, tutor inactive, or registration not verified' })
  @Roles('TUTOR')
  @Post(':id/accept')
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TutorOfferDetailDto> {
    return this.offersService.accept(user, id);
  }

  @ApiOperation({ summary: 'Reject a pending tutor offer' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: TutorOfferDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Offer belongs to another tutor' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Offer not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Offer is not pending' })
  @Roles('TUTOR')
  @Post(':id/reject')
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TutorOfferDetailDto> {
    return this.offersService.reject(user, id);
  }
}
