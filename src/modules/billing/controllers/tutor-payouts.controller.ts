import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import {
  ListTutorPayoutsQueryDto,
  MyTutorPayoutsQueryDto,
} from '../dto/billing-query.dto.js';
import {
  TutorPayoutDetailDto,
  TutorPayoutListResponseDto,
  TutorPayoutPeriodListResponseDto,
} from '../dto/tutor-payout-response.dto.js';
import { TutorPayoutsService } from '../services/tutor-payouts.service.js';

@ApiTags('tutor-payouts')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('tutor-payouts')
export class TutorPayoutsController {
  constructor(private readonly tutorPayoutsService: TutorPayoutsService) {}

  @ApiOperation({ summary: 'List own honor recaps (Tutor)' })
  @ApiResponse({ status: 200, type: TutorPayoutListResponseDto })
  @Roles('TUTOR')
  @Get('my')
  findMine(
    @CurrentUser() user: AuthUser,
    @Query() query: MyTutorPayoutsQueryDto,
  ): Promise<TutorPayoutListResponseDto> {
    return this.tutorPayoutsService.findAllForTutor(user, query);
  }

  @ApiOperation({ summary: 'List own honor recap periods (Tutor)' })
  @ApiResponse({ status: 200, type: TutorPayoutPeriodListResponseDto })
  @Roles('TUTOR')
  @Get('my/periods')
  findMyPeriods(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ): Promise<TutorPayoutPeriodListResponseDto> {
    return this.tutorPayoutsService.findPeriodsForTutor(user, query);
  }

  @ApiOperation({ summary: 'Get own honor recap detail (Tutor)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: TutorPayoutDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Honor recap belongs to another tutor' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Honor recap not found' })
  @Roles('TUTOR')
  @Get('my/:id')
  findMineOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TutorPayoutDetailDto> {
    return this.tutorPayoutsService.findOneForTutor(user, id);
  }

  @ApiOperation({ summary: 'List all tutor honor recaps' })
  @ApiResponse({ status: 200, type: TutorPayoutListResponseDto })
  @Roles('ADMIN')
  @Get()
  findAll(
    @Query() query: ListTutorPayoutsQueryDto,
  ): Promise<TutorPayoutListResponseDto> {
    return this.tutorPayoutsService.findAll(query);
  }

  @ApiOperation({ summary: 'List tutor honor recap periods' })
  @ApiResponse({ status: 200, type: TutorPayoutPeriodListResponseDto })
  @Roles('ADMIN')
  @Get('periods')
  findPeriods(
    @Query() query: PaginationQueryDto,
  ): Promise<TutorPayoutPeriodListResponseDto> {
    return this.tutorPayoutsService.findPeriods(query);
  }

  @ApiOperation({ summary: 'Get tutor honor recap detail' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: TutorPayoutDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Honor recap not found' })
  @Roles('ADMIN')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<TutorPayoutDetailDto> {
    return this.tutorPayoutsService.findOne(id);
  }

  @ApiOperation({ summary: 'Mark a tutor honor recap as paid (Admin)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: TutorPayoutDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Honor recap not found' })
  @Roles('ADMIN')
  @Post(':id/pay')
  @HttpCode(200)
  markPaid(@Param('id', ParseUUIDPipe) id: string): Promise<TutorPayoutDetailDto> {
    return this.tutorPayoutsService.markPaid(id);
  }
}
