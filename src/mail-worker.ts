import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MailWorkerModule } from './infrastructure/mail/worker/mail-worker.module.js';

async function bootstrap() {
  const logger = new Logger('MailWorker');
  const app = await NestFactory.createApplicationContext(MailWorkerModule);
  app.enableShutdownHooks();

  const shutdown = async (signal: string) => {
    logger.log(`Menerima ${signal}; menutup worker email...`);
    await app.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  logger.log('Worker antrean email aktif');
}

await bootstrap();
