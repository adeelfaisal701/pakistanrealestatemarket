import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AdminMutationRateLimitGuard } from '../admin/admin-mutation-rate-limit.guard';
import { Agency, AgencySchema } from '../agencies/schemas/agency.schema';
import { MaintenanceImageStorageService } from '../maintenance/maintenance-image-storage.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { User, UserSchema } from '../users/schemas/user.schema';
import { AdminVerificationController, VerificationController } from './verification.controller';
import { VerificationRequest, VerificationRequestSchema } from './verification.schema';
import { VerificationService } from './verification.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: VerificationRequest.name, schema: VerificationRequestSchema },
      { name: User.name, schema: UserSchema },
      { name: Agency.name, schema: AgencySchema },
    ]),
    NotificationsModule,
  ],
  controllers: [VerificationController, AdminVerificationController],
  providers: [VerificationService, MaintenanceImageStorageService, AdminMutationRateLimitGuard],
})
export class VerificationModule {}
