import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export type PushFeed = 'user' | 'buyer';
export type PushDeliveryStatus = 'pending' | 'sending' | 'ticketed' | 'delivered' | 'failed';

@Schema({ timestamps: true })
export class PushDelivery {
  @Prop({ required: true, enum: ['user', 'buyer'] })
  feed: PushFeed;

  @Prop({ type: Types.ObjectId, required: true })
  notificationId: Types.ObjectId;

  @Prop({ required: true })
  eventKey: string;

  @Prop({ type: Types.ObjectId, required: true })
  installationId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  userId: Types.ObjectId;

  @Prop({ required: true, enum: ['pending', 'sending', 'ticketed', 'delivered', 'failed'] })
  status: PushDeliveryStatus;

  @Prop({ default: 0 })
  attempts: number;

  @Prop({ required: true, type: Date })
  nextAttemptAt: Date;

  @Prop()
  ticketId?: string;

  @Prop()
  installationRevision?: number;

  @Prop()
  lastError?: string;

  @Prop({ required: true, type: Date })
  expiresAt: Date;
}

export const PushDeliverySchema = SchemaFactory.createForClass(PushDelivery);
PushDeliverySchema.index({ feed: 1, eventKey: 1, installationId: 1 }, { unique: true, name: 'unique_push_delivery' });
PushDeliverySchema.index({ status: 1, nextAttemptAt: 1 });
PushDeliverySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
