vi.hoisted(() => {
  process.env.JWT_SECRET ??= 'test-secret';
  process.env.REMINDERS_ENABLED = 'false';
  process.env.MAIL_QUEUE_ENABLED = 'false';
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
        expect(res.body.paths['/registrations/{registrationId}/schedule-slots/{slotId}/candidates'].get).toBeDefined();
        expect(res.body.paths['/registrations/{registrationId}/schedule-slots/{slotId}/offers'].post).toBeDefined();
        expect(res.body.paths['/schedules'].get).toBeDefined();
        expect(res.body.paths['/offers'].get).toBeDefined();
        expect(res.body.paths['/offers/{id}'].get).toBeDefined();
        expect(res.body.paths['/offers/{id}/accept'].post).toBeDefined();
        expect(res.body.paths['/offers/{id}/reject'].post).toBeDefined();
        expect(res.body.paths['/schedule-slots/{scheduleSlotId}/attendance'].post).toBeDefined();
        expect(res.body.paths['/assignments/{assignmentId}/schedule'].get).toBeDefined();
        expect(res.body.paths['/sessions'].get).toBeDefined();
        expect(res.body.paths['/sessions/{id}'].get).toBeDefined();
        expect(res.body.paths['/sessions/{id}/verify'].post).toBeDefined();
        expect(res.body.paths['/sessions/{id}/attendance'].patch).toBeDefined();
        expect(res.body.paths['/reports/student-billing'].get).toBeDefined();
        expect(res.body.paths['/reports/tutor-honor'].get).toBeDefined();
        expect(res.body.paths['/reports/my-billing'].get).toBeDefined();
        expect(res.body.paths['/billing/preview'].get).toBeDefined();
        expect(res.body.paths['/billing/runs'].get).toBeDefined();
        expect(res.body.paths['/billing/runs'].post).toBeDefined();
        expect(res.body.paths['/payout-runs'].get).toBeDefined();
        expect(res.body.paths['/payout-runs'].post).toBeDefined();
        expect(res.body.paths['/payout-runs/preview'].get).toBeDefined();
        expect(res.body.paths['/invoices'].get).toBeDefined();
        expect(res.body.paths['/invoices/my'].get).toBeDefined();
        expect(res.body.paths['/invoices/my/{id}'].get).toBeDefined();
        expect(res.body.paths['/invoices/{id}'].get).toBeDefined();
        expect(res.body.paths['/invoices/{id}/pay'].post).toBeDefined();
        expect(res.body.paths['/tutor-payouts'].get).toBeDefined();
        expect(res.body.paths['/tutor-payouts/my'].get).toBeDefined();
        expect(res.body.paths['/tutor-payouts/my/{id}'].get).toBeDefined();
        expect(res.body.paths['/tutor-payouts/{id}'].get).toBeDefined();
        expect(res.body.paths['/tutor-payouts/{id}/pay'].post).toBeDefined();
        expect(res.body.paths['/lesson-requests'].post).toBeDefined();
        expect(res.body.paths['/lesson-requests'].get).toBeDefined();
        expect(res.body.paths['/lesson-requests/{id}'].get).toBeDefined();
        expect(res.body.paths['/lesson-requests/{id}/accept'].post).toBeDefined();
        expect(res.body.paths['/lesson-requests/{id}/reject'].post).toBeDefined();
        expect(res.body.paths['/lesson-requests/{id}/counter-offer'].post).toBeDefined();
        expect(res.body.paths['/lesson-requests/{id}/cancel'].post).toBeDefined();
        expect(res.body.paths['/lesson-requests/{id}/approve'].post).toBeDefined();
        expect(res.body.paths['/lesson-requests/{id}/revoke'].post).toBeDefined();
        expect(res.body.paths['/activities'].get).toBeDefined();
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

  it('protects matching endpoints with authentication', () => {
    return request(app.getHttpServer())
      .get('/offers')
      .expect(401);
  });

  it('protects session endpoints with authentication', () => {
    return request(app.getHttpServer()).get('/sessions').expect(401);
  });

  it('protects report endpoints with authentication', () => {
    return request(app.getHttpServer()).get('/reports/student-billing').expect(401);
  });

  it('protects billing endpoints with authentication', () => {
    return request(app.getHttpServer())
      .get('/billing/preview?period=2026-01')
      .expect(401);
  });

  it('protects payout run endpoints with authentication', () => {
    return request(app.getHttpServer()).get('/payout-runs').expect(401);
  });

  it('protects invoice endpoints with authentication', () => {
    return request(app.getHttpServer()).get('/invoices').expect(401);
  });

  it('protects tutor payout endpoints with authentication', () => {
    return request(app.getHttpServer()).get('/tutor-payouts').expect(401);
  });

  it('protects lesson request and activity endpoints with authentication', async () => {
    await request(app.getHttpServer()).get('/lesson-requests').expect(401);
    await request(app.getHttpServer()).get('/activities').expect(401);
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
