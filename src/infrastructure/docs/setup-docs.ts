import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import type { Request, Response } from 'express';

export function isApiDocsEnabled(): boolean {
  const raw = process.env.ENABLE_API_DOCS?.trim().toLowerCase();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return process.env.NODE_ENV !== 'production';
}

export function setupApiDocs(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Pintara Server API')
    .setDescription(
      'Backend API for a tutoring institution management application: authentication and account management for Admin, Tutor, and Parent.',
    )
    .setVersion('1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'access-token')
    .addCookieAuth('refresh_token')
    .addTag('auth', 'Authentication, sessions, and password reset')
    .addTag('users', 'Account management by Admin')
    .build();

  const document = SwaggerModule.createDocument(app, config);

  const instance = app.getHttpAdapter().getInstance();
  instance.get('/docs-json', (_req: Request, res: Response) => {
    res.json(document);
  });

  app.use('/docs', apiReference({ content: document }));
}
