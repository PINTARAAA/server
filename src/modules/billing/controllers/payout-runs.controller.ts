import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import {
  CreatePayoutRunDto,
  PeriodQueryDto,
} from '../dto/billing-query.dto.js';
import {
  PayoutPreviewResponseDto,
  PayoutRunListResponseDto,
  PayoutRunResponseDto,
  PayoutSummaryDto,
} from '../dto/payout-run-response.dto.js';
import { PayoutRunsService } from '../services/payout-runs.service.js';

@ApiTags('payout-runs')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('payout-runs')
export class PayoutRunsController {
  constructor(private readonly payoutRunsService: PayoutRunsService) {}

  @ApiOperation({
    summary: 'Preview tutor honor from invoiced sessions that have not been paid out',
  })
  @ApiResponse({ status: 200, type: PayoutPreviewResponseDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'Invalid period format',
  })
  @Roles('ADMIN')
  @Get('preview')
  getPreview(@Query() query: PeriodQueryDto): Promise<PayoutPreviewResponseDto> {
    return this.payoutRunsService.getPreview(query.period);
  }

  @ApiOperation({
    summary: 'Get lightweight tutor honor issuance summary for a period',
  })
  @ApiResponse({ status: 200, type: PayoutSummaryDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'Invalid period format',
  })
  @Roles('ADMIN')
  @Get('summary')
  getSummary(@Query() query: PeriodQueryDto): Promise<PayoutSummaryDto> {
    return this.payoutRunsService.getSummary(query.period);
  }

  @ApiOperation({ summary: 'Issue monthly tutor honor payouts' })
  @ApiResponse({ status: 201, type: PayoutRunResponseDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'No eligible invoiced sessions or invalid period',
  })
  @Roles('ADMIN')
  @Post()
  createRun(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePayoutRunDto,
  ): Promise<PayoutRunResponseDto> {
    return this.payoutRunsService.createRun(user, dto);
  }

  @ApiOperation({ summary: 'List payout runs' })
  @ApiResponse({ status: 200, type: PayoutRunListResponseDto })
  @Roles('ADMIN')
  @Get()
  listRuns(
    @Query() query: PaginationQueryDto,
  ): Promise<PayoutRunListResponseDto> {
    return this.payoutRunsService.listRuns(query);
  }
}
