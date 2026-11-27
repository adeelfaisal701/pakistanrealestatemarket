import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ timestamps: true })
export class PushInstallation {
  @Prop({ type: Types.ObjectId, required: true })
  userId: Types.ObjectId;

  @Prop({ required: true, enum: ['android'] })
  platform: string;

  @Prop({ required: true, select: false })
  token: string;

  @Prop({ required: true, select: false })
  secretHash: string;

  @Prop({ required: true, min: 0 })
  revision: number;

  @Prop({ required: true })
  active: boolean;

  @Prop({ required: true, type: Date })
  expiresAt: Date;
}

export const PushInstallationSchema = SchemaFactory.createForClass(PushInstallation);
PushInstallationSchema.index({ token: 1 }, { unique: true, name: 'unique_push_installation_token' });
PushInstallationSchema.index({ userId: 1, active: 1, expiresAt: 1 });
