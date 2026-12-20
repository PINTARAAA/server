import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DatabaseModule } from '../../database/database.module.js';
import { loadMailConfig } from '../mail.config.js';
import { LogTransport } from '../transport/log.transport.js';
import {
  MAIL_TRANSPORT,
  type MailTransport,
} from '../transport/mail-transport.interface.js';
import { SmtpTransport } from '../transport/smtp.transport.js';
import { MailJobStatusService } from '../queue/mail-job-status.service.js';
import {
  loadMailQueueConfig,
  MAIL_QUEUE_CONFIG,
} from '../queue/mail-queue.config.js';
import { MailWorkerService } from '../queue/mail-worker.service.js';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule],
  providers: [
    {
      provide: MAIL_QUEUE_CONFIG,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        loadMailQueueConfig(configService),
    },
    {
      provide: MAIL_TRANSPORT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): MailTransport => {
        const config = loadMailConfig(configService);
        return config.driver === 'smtp'
          ? new SmtpTransport(config)
          : new LogTransport();
      },
    },
    MailJobStatusService,
    MailWorkerService,
  ],
})
export class MailWorkerModule {}
