import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import {
  CreateBillingRunDto,
  PeriodQueryDto,
} from '../dto/billing-query.dto.js';
import {
  BillingPreviewResponseDto,
  BillingRunListResponseDto,
  BillingRunResponseDto,
  BillingSummaryDto,
} from '../dto/billing-response.dto.js';
import { BillingService } from '../services/billing.service.js';

@ApiTags('billing')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @ApiOperation({
    summary: 'Preview monthly parent invoices from unbilled completed sessions',
  })
  @ApiResponse({ status: 200, type: BillingPreviewResponseDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'Invalid period format',
  })
  @Roles('ADMIN')
  @Get('preview')
  getPreview(@Query() query: PeriodQueryDto): Promise<BillingPreviewResponseDto> {
    return this.billingService.getPreview(query.period);
  }

  @ApiOperation({
    summary: 'Get lightweight invoice issuance summary for a period',
  })
  @ApiResponse({ status: 200, type: BillingSummaryDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'Invalid period format',
  })
  @Roles('ADMIN')
  @Get('summary')
  getSummary(@Query() query: PeriodQueryDto): Promise<BillingSummaryDto> {
    return this.billingService.getSummary(query.period);
  }

  @ApiOperation({ summary: 'Issue monthly parent invoices' })
  @ApiResponse({ status: 201, type: BillingRunResponseDto })
  @ApiResponse({
    status: 400,
    type: ErrorResponseDto,
    description: 'No unbilled sessions, invalid period, or invalid due date',
  })
  @Roles('ADMIN')
  @Post('runs')
  createRun(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateBillingRunDto,
  ): Promise<BillingRunResponseDto> {
    return this.billingService.createRun(user, dto);
  }

  @ApiOperation({ summary: 'List billing runs' })
  @ApiResponse({ status: 200, type: BillingRunListResponseDto })
  @Roles('ADMIN')
  @Get('runs')
  listRuns(
    @Query() query: PaginationQueryDto,
  ): Promise<BillingRunListResponseDto> {
    return this.billingService.listRuns(query);
  }
}
