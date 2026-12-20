import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { RedisCacheModule } from './infrastructure/cache/index.js';
import { DatabaseModule } from './infrastructure/database/index.js';
import { MailModule } from './infrastructure/mail/mail.module.js';
import { WhatsAppModule } from './infrastructure/whatsapp/whatsapp.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { LessonRequestsModule } from './modules/lesson-requests/lesson-requests.module.js';
import { LessonSessionsModule } from './modules/lesson-sessions/lesson-sessions.module.js';
import { MasterDataModule } from './modules/master-data/master-data.module.js';
import { MatchingModule } from './modules/matching/matching.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { PublicModule } from './modules/public/public.module.js';
import { RegistrationsModule } from './modules/registrations/registrations.module.js';
import { StudentsModule } from './modules/students/students.module.js';
import { ScheduledJobsModule } from './modules/scheduled-jobs/scheduled-jobs.module.js';
import { TutorsModule } from './modules/tutors/tutors.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    RedisCacheModule,
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    DatabaseModule,
    MailModule,
    WhatsAppModule,
    NotificationsModule,
    AuthModule,
    PublicModule,
    UsersModule,
    MasterDataModule,
    RegistrationsModule,
    StudentsModule,
    TutorsModule,
    MatchingModule,
    LessonSessionsModule,
    LessonRequestsModule,
    BillingModule,
    PaymentsModule,
    DashboardModule,
    ScheduledJobsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
