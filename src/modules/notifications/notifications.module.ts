import { Global, Module } from '@nestjs/common';
import { NotificationsController } from './controllers/notifications.controller.js';
import { NotificationOutboxDispatcher } from './services/notification-outbox.dispatcher.js';
import { NotificationsService } from './services/notifications.service.js';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationOutboxDispatcher],
  exports: [NotificationsService, NotificationOutboxDispatcher],
})
export class NotificationsModule {}
