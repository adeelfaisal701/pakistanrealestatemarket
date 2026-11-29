import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminMutationRateLimitGuard } from '../admin/admin-mutation-rate-limit.guard';
import { PropertyImageStorageService } from '../properties/property-image-storage.service';
import { AdminPromotionsController } from './admin-promotions.controller';
import { PromoMediaStorageService } from './promo-media-storage.service';
import { PromoMediaUploadInterceptor } from './promo-media-upload.interceptor';
import { PromotionsController } from './promotions.controller';
import { Agency, AgencySchema } from '../agencies/schemas/agency.schema';
import { NotificationsModule } from '../notifications/notifications.module';
import { PropertyAdvertisement, PropertyAdvertisementSchema } from '../properties/schemas/property-advertisement.schema';
import { Property, PropertySchema } from '../properties/schemas/property.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { AdminListingCreditController, ListingCreditController } from './listing-credit.controller';
import { ListingCreditService } from './listing-credit.service';
import { CreditTransaction, CreditTransactionSchema, CreditWallet, CreditWalletSchema, ListingPackageSettings, ListingPackageSettingsSchema } from './schemas/listing-credit.schema';
import { PromotionsService } from './promotions.service';
import { PromoCampaign, PromoCampaignSchema } from './schemas/promo-campaign.schema';
import { PromoDailyStat, PromoDailyStatSchema } from './schemas/promo-daily-stat.schema';
import { PromoEventDedup, PromoEventDedupSchema } from './schemas/promo-event-dedup.schema';
import { PromoSettings, PromoSettingsSchema } from './schemas/promo-settings.schema';

@Module({
  imports: [
    NotificationsModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Agency.name, schema: AgencySchema },
      { name: Property.name, schema: PropertySchema },
      { name: PropertyAdvertisement.name, schema: PropertyAdvertisementSchema },
      { name: CreditWallet.name, schema: CreditWalletSchema },
      { name: CreditTransaction.name, schema: CreditTransactionSchema },
      { name: ListingPackageSettings.name, schema: ListingPackageSettingsSchema },
      { name: PromoCampaign.name, schema: PromoCampaignSchema },
      { name: PromoDailyStat.name, schema: PromoDailyStatSchema },
      { name: PromoEventDedup.name, schema: PromoEventDedupSchema },
      { name: PromoSettings.name, schema: PromoSettingsSchema },
    ]),
  ],
  controllers: [AdminPromotionsController, PromotionsController, ListingCreditController, AdminListingCreditController],
  providers: [PromotionsService, ListingCreditService, PromoMediaStorageService, PromoMediaUploadInterceptor, PropertyImageStorageService, AdminMutationRateLimitGuard],
})
export class PromotionsModule {}
