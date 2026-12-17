vi.hoisted(() => {
  process.env.JWT_SECRET ??= 'test-secret';
});

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { setupApiDocs } from './../src/infrastructure/docs/setup-docs.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    setupApiDocs(app);
    await app.init();
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  it('serves OpenAPI document at /docs-json', () => {
    return request(app.getHttpServer())
      .get('/docs-json')
      .expect(200)
      .expect((res) => {
        expect(res.body.openapi).toBeDefined();
        expect(res.body.info.title).toBe('Pintara Server API');
        expect(res.body.paths['/auth/login'].post.responses['200'].content['application/json'].schema).toBeDefined();
        expect(res.body.paths['/auth/login'].post.responses['401'].content['application/json'].schema).toBeDefined();
        expect(res.body.paths['/users'].get.responses['200'].content['application/json'].schema).toBeDefined();
        expect(res.body.paths['/users'].post.requestBody.content['application/json'].schema).toBeDefined();
        expect(res.body.paths['/education-levels'].get).toBeDefined();
        expect(res.body.paths['/education-levels/reorder'].patch).toBeDefined();
        expect(res.body.paths['/education-levels/{id}/grades/reorder'].patch).toBeDefined();
        expect(res.body.paths['/education-levels/{id}/tariff'].get).toBeDefined();
        expect(res.body.paths['/education-levels/{id}/tariffs'].post).toBeDefined();
        expect(res.body.paths['/subjects'].patch).toBeUndefined();
        expect(res.body.paths['/subjects/{id}'].patch).toBeDefined();
        expect(res.body.paths['/registrations'].get).toBeDefined();
        expect(res.body.paths['/registrations'].post).toBeDefined();
        expect(res.body.paths['/registrations/{id}'].get).toBeDefined();
        expect(res.body.paths['/registrations/{id}'].patch).toBeDefined();
        expect(res.body.paths['/registrations/{id}/resubmit'].post).toBeDefined();
        expect(res.body.paths['/registrations/{id}/verify'].post).toBeDefined();
        expect(res.body.paths['/registrations/{id}/reject'].post).toBeDefined();
        expect(res.body.paths['/tutors/me'].get).toBeDefined();
        expect(res.body.paths['/tutors/me'].patch).toBeDefined();
        expect(res.body.paths['/tutors/me/subjects'].put).toBeDefined();
        expect(res.body.paths['/tutors/me/availability'].put).toBeDefined();
        expect(res.body.paths['/tutors'].get).toBeDefined();
        expect(res.body.paths['/tutors/{userId}'].get).toBeDefined();
        expect(res.body.paths['/tutors/{userId}'].patch).toBeDefined();
        expect(res.body.paths['/tutors/{userId}/subjects'].put).toBeDefined();
        expect(res.body.paths['/tutors/{userId}/availability'].put).toBeDefined();
      });
  });

  it('protects master data endpoints with authentication', () => {
    return request(app.getHttpServer()).get('/education-levels').expect(401);
  });

  it('protects master data writes with authentication', () => {
    return request(app.getHttpServer())
      .post('/subjects')
      .send({ code: 'MAT', name: 'Matematika', levelIds: [] })
      .expect(401);
  });

  it('protects registration endpoints with authentication', () => {
    return request(app.getHttpServer()).get('/registrations').expect(401);
  });

  it('protects registration creation with authentication', () => {
    return request(app.getHttpServer()).post('/registrations').send({}).expect(401);
  });

  it('protects tutor endpoints with authentication', () => {
    return request(app.getHttpServer()).get('/tutors/me').expect(401);
  });

  it('protects tutor admin list with authentication', () => {
    return request(app.getHttpServer()).get('/tutors').expect(401);
  });

  it('serves Scalar reference at /docs', () => {
    return request(app.getHttpServer())
      .get('/docs')
      .expect(200)
      .expect((res) => {
        expect(res.text).toContain('scalar');
      });
  });

  afterEach(async () => {
    await app.close();
  });
});
