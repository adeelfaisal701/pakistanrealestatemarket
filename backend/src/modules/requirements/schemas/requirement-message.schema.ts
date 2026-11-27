import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export const REQUIREMENT_MESSAGE_LIMIT = 2000;

@Schema({ timestamps: true })
export class RequirementMessage {
  createdAt: Date;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  conversationId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  senderId: Types.ObjectId;

  @Prop({ type: String, required: true, immutable: true })
  requestId: string;

  @Prop({ type: String, required: true, maxlength: REQUIREMENT_MESSAGE_LIMIT })
  text: string;
}

export const RequirementMessageSchema = SchemaFactory.createForClass(RequirementMessage);
RequirementMessageSchema.index({ conversationId: 1, _id: -1 });
RequirementMessageSchema.index({ conversationId: 1, senderId: 1, requestId: 1 }, { unique: true });
