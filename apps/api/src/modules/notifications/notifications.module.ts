import { Module, Global } from '@nestjs/common';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { NotificationRouter } from './notification-router.service';
import { ActivityOutboxService } from './activity-outbox.service';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsGateway,
    NotificationsService,
    NotificationRouter,
    ActivityOutboxService,
  ],
  exports: [
    NotificationsService,
    NotificationsGateway,
    NotificationRouter,
    ActivityOutboxService,
  ],
})
export class NotificationsModule {}
