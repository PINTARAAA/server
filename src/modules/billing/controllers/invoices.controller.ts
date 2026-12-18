import {
  Body,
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
  ListInvoicesQueryDto,
  MyInvoicesQueryDto,
} from '../dto/billing-query.dto.js';
import {
  InvoiceDetailDto,
  InvoiceListResponseDto,
  InvoicePeriodListResponseDto,
} from '../dto/invoice-response.dto.js';
import { InvoicesService } from '../services/invoices.service.js';
import { PaymentsService } from '../../payments/payments.service.js';
import { InvoicePaymentInitDto } from '../../payments/dto/payment-response.dto.js';
import { SyncInvoicePaymentDto } from '../../payments/dto/sync-payment.dto.js';

@ApiTags('invoices')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('invoices')
export class InvoicesController {
  constructor(
    private readonly invoicesService: InvoicesService,
    private readonly paymentsService: PaymentsService,
  ) {}

  @ApiOperation({ summary: 'List own invoices (Parent)' })
  @ApiResponse({ status: 200, type: InvoiceListResponseDto })
  @Roles('PARENT')
  @Get('my')
  findMine(
    @CurrentUser() user: AuthUser,
    @Query() query: MyInvoicesQueryDto,
  ): Promise<InvoiceListResponseDto> {
    return this.invoicesService.findAllForParent(user, query);
  }

  @ApiOperation({ summary: 'List own invoice periods (Parent)' })
  @ApiResponse({ status: 200, type: InvoicePeriodListResponseDto })
  @Roles('PARENT')
  @Get('my/periods')
  findMyPeriods(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationQueryDto,
  ): Promise<InvoicePeriodListResponseDto> {
    return this.invoicesService.findPeriodsForParent(user, query);
  }

  @ApiOperation({ summary: 'Get own invoice detail (Parent)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: InvoiceDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Invoice belongs to another parent' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Invoice not found' })
  @Roles('PARENT')
  @Get('my/:id')
  findMineOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InvoiceDetailDto> {
    return this.invoicesService.findOneForParent(user, id);
  }

  @ApiOperation({ summary: 'Start online payment for own invoice (Parent)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 201, type: InvoicePaymentInitDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Invoice belongs to another parent' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Invoice not found' })
  @Roles('PARENT')
  @Post('my/:id/payment')
  createPayment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InvoicePaymentInitDto> {
    return this.paymentsService.createPaymentForParent(user, id);
  }

  @ApiOperation({ summary: 'Sync own invoice online payment status (Parent)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: InvoiceDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Invoice belongs to another parent' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Invoice not found' })
  @Roles('PARENT')
  @Post('my/:id/payment/sync')
  @HttpCode(200)
  async syncPayment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SyncInvoicePaymentDto,
  ): Promise<InvoiceDetailDto> {
    await this.paymentsService.syncPaymentForParent(user, id, dto?.orderId);
    return this.invoicesService.findOneForParent(user, id);
  }

  @ApiOperation({ summary: 'List all invoices' })
  @ApiResponse({ status: 200, type: InvoiceListResponseDto })
  @Roles('ADMIN')
  @Get()
  findAll(@Query() query: ListInvoicesQueryDto): Promise<InvoiceListResponseDto> {
    return this.invoicesService.findAll(query);
  }

  @ApiOperation({ summary: 'List invoice periods' })
  @ApiResponse({ status: 200, type: InvoicePeriodListResponseDto })
  @Roles('ADMIN')
  @Get('periods')
  findPeriods(
    @Query() query: PaginationQueryDto,
  ): Promise<InvoicePeriodListResponseDto> {
    return this.invoicesService.findPeriods(query);
  }

  @ApiOperation({ summary: 'Get invoice detail' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: InvoiceDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Invoice not found' })
  @Roles('ADMIN')
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<InvoiceDetailDto> {
    return this.invoicesService.findOne(id);
  }

  @ApiOperation({ summary: 'Sync invoice online payment status (Admin)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: InvoiceDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Invoice not found' })
  @Roles('ADMIN')
  @Post(':id/payment/sync')
  @HttpCode(200)
  async syncPaymentForAdmin(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SyncInvoicePaymentDto,
  ): Promise<InvoiceDetailDto> {
    await this.paymentsService.syncPaymentForAdmin(id, dto?.orderId);
    return this.invoicesService.findOne(id);
  }

  @ApiOperation({ summary: 'Mark an invoice as paid (Admin)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: InvoiceDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Invoice not found' })
  @Roles('ADMIN')
  @Post(':id/pay')
  @HttpCode(200)
  markPaid(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InvoiceDetailDto> {
    return this.invoicesService.markPaid(id, user);
  }
}
