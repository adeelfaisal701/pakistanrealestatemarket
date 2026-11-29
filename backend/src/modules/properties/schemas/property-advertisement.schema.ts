import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { listingPackageKeys, type ListingPackage } from '../../promotions/listing-credit.constants';

export type PropertyAdvertisementDocument = PropertyAdvertisement & Document;

export enum PropertyAdvertisementStatus {
  DRAFT = 'draft',
  PENDING_REVIEW = 'pending_review',
  PUBLISHED = 'published',
  REJECTED = 'rejected',
  PAUSED = 'paused',
  ENDED = 'ended',
  REMOVED = 'removed',
}

@Schema({ _id: false })
export class ListingCreditPromotion {
  @Prop({ type: String, required: true, enum: listingPackageKeys }) package: ListingPackage;
  @Prop({ type: Types.ObjectId, ref: 'CreditTransaction', required: true }) transactionId: Types.ObjectId;
  @Prop({ type: Date, required: true }) activatedAt: Date;
  @Prop({ type: Date, required: true }) publishedAt: Date;
  @Prop({ type: Date, required: true }) expiresAt: Date;
  @Prop({ type: String, enum: ['active', 'inactive', 'revoked'] }) status?: 'active' | 'inactive' | 'revoked';
  @Prop({ type: Date }) revokedAt?: Date;
  @Prop({ type: Types.ObjectId, ref: 'User' }) revokedBy?: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'CreditTransaction' }) revocationTransactionId?: Types.ObjectId;
}

@Schema({ timestamps: true })
export class PropertyAdvertisement {
  @Prop({ type: Types.ObjectId, ref: 'Property', required: true })
  propertyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  agentId: Types.ObjectId;

  @Prop({
    type: String,
    enum: PropertyAdvertisementStatus,
    default: PropertyAdvertisementStatus.PENDING_REVIEW,
    index: true,
  })
  status: PropertyAdvertisementStatus;

  @Prop({ type: Date, default: Date.now })
  submittedAt: Date;

  @Prop()
  approvedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  moderatedBy?: Types.ObjectId;

  @Prop()
  moderationNotes?: string;

  @Prop()
  pausedAt?: Date;

  @Prop()
  endedAt?: Date;

  @Prop({ type: Date })
  publishedAt?: Date;

  @Prop({ type: SchemaFactory.createForClass(ListingCreditPromotion), select: false })
  creditPromotion?: ListingCreditPromotion;

  /** Server-owned listing validity boundary. Availability confirmations never change it. */
  @Prop({ type: Date, index: true })
  expiresAt?: Date;

  @Prop({ type: Date })
  lastAvailabilityConfirmedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  lastAvailabilityConfirmedBy?: Types.ObjectId;

  @Prop({ type: Date, index: true })
  nextAvailabilityConfirmationAt?: Date;

  @Prop({ type: Boolean })
  confirmationEventPending?: boolean;

  @Prop({ type: String, enum: ['agent', 'admin'] })
  lastAvailabilityConfirmerRole?: 'agent' | 'admin';

  @Prop({ type: Date })
  previousConfirmationDeadline?: Date;

  @Prop({ type: Date })
  expiredAt?: Date;

  @Prop({ type: Date })
  initialPublishedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  initialPublishedBy?: Types.ObjectId;

  @Prop({ type: String, enum: ['agent', 'admin'] })
  initialPublisherRole?: 'agent' | 'admin';

  @Prop({ type: Boolean })
  publicationEventPending?: boolean;

  @Prop({ type: Date })
  lastRenewedAt?: Date;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  lastRenewedBy?: Types.ObjectId;

  @Prop({ type: Date })
  previousRenewalExpiry?: Date;

  @Prop({ type: Date })
  renewalProcessedAt?: Date;

  @Prop({ type: Date })
  upcomingConfirmationNotifiedAt?: Date;

  @Prop({ type: Date })
  confirmationReminderNotifiedAt?: Date;

  @Prop({ type: Date })
  upcomingExpiryNotifiedAt?: Date;

  /** Set only after expiry side effects have been reconciled. */
  @Prop({ type: Date })
  expiryProcessedAt?: Date;
}

export const PropertyAdvertisementSchema =
  SchemaFactory.createForClass(PropertyAdvertisement);

PropertyAdvertisementSchema.index({ propertyId: 1 }, { unique: true });
PropertyAdvertisementSchema.index({ agentId: 1, status: 1, createdAt: -1 });
PropertyAdvertisementSchema.index({ status: 1, expiresAt: 1 });
PropertyAdvertisementSchema.index({ status: 1, nextAvailabilityConfirmationAt: 1 });
PropertyAdvertisementSchema.index({ expiredAt: 1, expiryProcessedAt: 1 });

PropertyAdvertisementSchema.index({ status: 1, publishedAt: 1 });

PropertyAdvertisementSchema.index({ renewalProcessedAt: 1, lastRenewedAt: 1 });

PropertyAdvertisementSchema.index({ publicationEventPending: 1 });

PropertyAdvertisementSchema.index({ confirmationEventPending: 1 });
