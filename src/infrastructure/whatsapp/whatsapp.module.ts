import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LogTransport } from './transport/log.transport.js';
import { WahaTransport } from './transport/waha.transport.js';
import {
  WHATSAPP_TRANSPORT,
  type WhatsAppTransport,
} from './transport/whatsapp-transport.interface.js';
import { loadWhatsAppConfig } from './whatsapp.config.js';
import { WhatsAppService } from './whatsapp.service.js';

@Global()
@Module({
  providers: [
    {
      provide: WHATSAPP_TRANSPORT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): WhatsAppTransport => {
        const config = loadWhatsAppConfig(configService);
        return config.driver === 'waha'
          ? new WahaTransport(config)
          : new LogTransport();
      },
    },
    {
      provide: WhatsAppService,
      inject: [WHATSAPP_TRANSPORT, ConfigService],
      useFactory: (
        transport: WhatsAppTransport,
        configService: ConfigService,
      ) => new WhatsAppService(transport, configService),
    },
  ],
  exports: [WhatsAppService],
})
export class WhatsAppModule {}
