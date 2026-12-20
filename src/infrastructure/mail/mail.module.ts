import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service.js';
import { MailJobStatusService } from './queue/mail-job-status.service.js';
import {
  loadMailQueueConfig,
  MAIL_QUEUE_CONFIG,
} from './queue/mail-queue.config.js';
import { MailQueueService } from './queue/mail-queue.service.js';

@Global()
@Module({
  providers: [
    {
      provide: MAIL_QUEUE_CONFIG,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        loadMailQueueConfig(configService),
    },
    MailQueueService,
    MailJobStatusService,
    MailService,
  ],
  exports: [MailService, MailJobStatusService],
})
export class MailModule {}
