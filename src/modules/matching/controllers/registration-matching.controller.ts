import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { CandidatesService } from '../services/candidates.service.js';
import { OffersService } from '../services/offers.service.js';
import { CandidateListResponseDto } from '../dto/candidate-response.dto.js';
import { CreateOfferDto } from '../dto/create-offer.dto.js';
import { ListCandidatesQueryDto } from '../dto/list-candidates-query.dto.js';
import { TutorOfferDetailDto } from '../dto/offer-response.dto.js';

@ApiTags('matching')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('registrations')
export class RegistrationMatchingController {
  constructor(
    private readonly candidatesService: CandidatesService,
    private readonly offersService: OffersService,
  ) {}

  @ApiOperation({ summary: 'List active tutors as candidates for one schedule slot' })
  @ApiParam({ name: 'registrationId', format: 'uuid' })
  @ApiParam({ name: 'slotId', format: 'uuid' })
  @ApiResponse({ status: 200, type: CandidateListResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Registration or slot not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Registration is not verified' })
  @Roles('ADMIN')
  @Get(':registrationId/schedule-slots/:slotId/candidates')
  findCandidates(
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Param('slotId', ParseUUIDPipe) slotId: string,
    @Query() query: ListCandidatesQueryDto,
  ): Promise<CandidateListResponseDto> {
    return this.candidatesService.findCandidates(registrationId, slotId, query);
  }

  @ApiOperation({ summary: 'Create a tutor offer for one schedule slot' })
  @ApiParam({ name: 'registrationId', format: 'uuid' })
  @ApiParam({ name: 'slotId', format: 'uuid' })
  @ApiResponse({ status: 201, type: TutorOfferDetailDto, description: 'Offer created' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid request data' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Registration, slot, or tutor not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Registration not verified, slot already active/pending, tutor inactive, or duplicate offer' })
  @Roles('ADMIN')
  @Post(':registrationId/schedule-slots/:slotId/offers')
  createOffer(
    @CurrentUser() user: AuthUser,
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Param('slotId', ParseUUIDPipe) slotId: string,
    @Body() dto: CreateOfferDto,
  ): Promise<TutorOfferDetailDto> {
    return this.offersService.createOffer(user, registrationId, slotId, dto);
  }
}
