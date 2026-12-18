import {
  Body,
  Controller,
  HttpCode,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @ApiOperation({ summary: 'Midtrans payment notification webhook' })
  @ApiResponse({ status: 200, description: 'Notification processed' })
  @Public()
  @SkipThrottle()
  @Post('midtrans/notification')
  @HttpCode(200)
  handleMidtransNotification(
    @Body() body: Record<string, unknown>,
  ): Promise<{ received: true }> {
    return this.paymentsService.handleMidtransNotification(body);
  }
}
