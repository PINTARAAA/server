import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { BillingController } from './controllers/billing.controller.js';
import { InvoicesController } from './controllers/invoices.controller.js';
import { PayoutRunsController } from './controllers/payout-runs.controller.js';
import { TutorPayoutsController } from './controllers/tutor-payouts.controller.js';
import { BillingService } from './services/billing.service.js';
import { InvoicesService } from './services/invoices.service.js';
import { PayoutRunsService } from './services/payout-runs.service.js';
import { TutorPayoutsService } from './services/tutor-payouts.service.js';

@Module({
  imports: [PaymentsModule],
  controllers: [
    BillingController,
    InvoicesController,
    PayoutRunsController,
    TutorPayoutsController,
  ],
  providers: [BillingService, InvoicesService, PayoutRunsService, TutorPayoutsService],
})
export class BillingModule {}
