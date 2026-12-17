import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { isApiDocsEnabled, setupApiDocs } from './infrastructure/docs/setup-docs.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  const frontendOrigin = process.env.FRONTEND_ORIGIN;
  app.enableCors({
    origin: frontendOrigin ? frontendOrigin.split(',').map((origin) => origin.trim()) : true,
    credentials: true,
  });

  if (isApiDocsEnabled()) {
    setupApiDocs(app);
  }

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
