import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PropertyAvailabilityEventDocument = PropertyAvailabilityEvent & Document;

export enum PropertyAvailabilityEventType {
  PUBLISHED = 'published',
  CONFIRMED = 'confirmed',
  INVENTORY_CHANGED = 'inventory_changed',
  RENEWED = 'renewed',
  EXPIRED = 'expired',
}

@Schema({ timestamps: true })
export class PropertyAvailabilityEvent {
  @Prop({ type: Types.ObjectId, ref: 'Property', required: true, index: true })
  propertyId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'PropertyAdvertisement', required: true, index: true })
  advertisementId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  actorId?: Types.ObjectId;

  @Prop({ required: true, enum: ['agent', 'admin', 'system'] })
  actorRole: 'agent' | 'admin' | 'system';

  @Prop({ required: true, enum: PropertyAvailabilityEventType })
  type: PropertyAvailabilityEventType;

  @Prop({ type: String })
  inventoryStatus?: string;

  @Prop({ type: Date })
  previousDeadline?: Date;

  @Prop({ type: Date })
  nextDeadline?: Date;

  @Prop({ type: Date })
  expiresAt?: Date;

  @Prop({ type: Date })
  previousExpiry?: Date;

  @Prop({ type: Date, required: true, default: Date.now })
  occurredAt: Date;

  @Prop({ required: true, maxlength: 240 })
  dedupeKey: string;
}

export const PropertyAvailabilityEventSchema =
  SchemaFactory.createForClass(PropertyAvailabilityEvent);

PropertyAvailabilityEventSchema.index(
  { advertisementId: 1, dedupeKey: 1 },
  { unique: true, name: 'unique_property_availability_event' },
);
PropertyAvailabilityEventSchema.index({ propertyId: 1, occurredAt: -1, _id: -1 });
