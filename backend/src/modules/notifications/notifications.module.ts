import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../users/schemas/user.schema';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PushInstallationsController } from './push-installations.controller';
import { PushInstallationsService } from './push-installations.service';
import { PushInstallation, PushInstallationSchema } from './schemas/push-installation.schema';
import { PushDelivery, PushDeliverySchema } from './schemas/push-delivery.schema';
import { BuyerNotification, BuyerNotificationSchema } from '../buyer/schemas/buyer-notification.schema';
import { ExpoPushTransport } from './expo-push.transport';
import { PushDeliveryService } from './push-delivery.service';
import { PushInboxService } from './push-inbox.service';
import { MarketplaceNotificationAudience } from './marketplace-notification-audience.service';
import { BuyerProfile, BuyerProfileSchema } from '../buyer/schemas/buyer-profile.schema';
import { SavedSearch, SavedSearchSchema } from '../buyer/schemas/saved-search.schema';
import { Property, PropertySchema } from '../properties/schemas/property.schema';
import { MaintenanceRequest, MaintenanceRequestSchema } from '../maintenance/schemas/maintenance-request.schema';
import {
  UserNotification,
  UserNotificationSchema,
} from './schemas/user-notification.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: UserNotification.name, schema: UserNotificationSchema },
      { name: PushInstallation.name, schema: PushInstallationSchema },
      { name: PushDelivery.name, schema: PushDeliverySchema },
      { name: BuyerNotification.name, schema: BuyerNotificationSchema },
      { name: BuyerProfile.name, schema: BuyerProfileSchema },
      { name: SavedSearch.name, schema: SavedSearchSchema },
      { name: Property.name, schema: PropertySchema },
      { name: MaintenanceRequest.name, schema: MaintenanceRequestSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [NotificationsController, PushInstallationsController],
  providers: [NotificationsService, PushInstallationsService, ExpoPushTransport, PushDeliveryService, PushInboxService, MarketplaceNotificationAudience],
  exports: [NotificationsService, MarketplaceNotificationAudience],
})
export class NotificationsModule {}
