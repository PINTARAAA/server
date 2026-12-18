import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { loadMailConfig } from './mail.config.js';
import { MailService } from './mail.service.js';
import { LogTransport } from './transport/log.transport.js';
import {
  MAIL_TRANSPORT,
  type MailTransport,
} from './transport/mail-transport.interface.js';
import { SmtpTransport } from './transport/smtp.transport.js';

@Global()
@Module({
  providers: [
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
    {
      provide: MailService,
      inject: [MAIL_TRANSPORT, ConfigService],
      useFactory: (transport: MailTransport, configService: ConfigService) =>
        new MailService(transport, configService),
    },
  ],
  exports: [MailService],
})
export class MailModule {}
