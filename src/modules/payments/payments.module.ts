import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentsController } from './payments.controller.js';
import { MidtransClient } from './midtrans.client.js';
import { loadMidtransConfig, MIDTRANS_CONFIG } from './payments.config.js';
import { PaymentsService } from './payments.service.js';

@Module({
  controllers: [PaymentsController],
  providers: [
    {
      provide: MIDTRANS_CONFIG,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        loadMidtransConfig(configService),
    },
    MidtransClient,
    PaymentsService,
  ],
  exports: [PaymentsService, MidtransClient, MIDTRANS_CONFIG],
})
export class PaymentsModule {}
