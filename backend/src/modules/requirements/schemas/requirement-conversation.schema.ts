import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ timestamps: true })
export class RequirementConversation {
  createdAt: Date;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  requirementId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  buyerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, immutable: true })
  initiatorId: Types.ObjectId;
}

export const RequirementConversationSchema = SchemaFactory.createForClass(RequirementConversation);
RequirementConversationSchema.index({ requirementId: 1, initiatorId: 1 }, { unique: true });
RequirementConversationSchema.index({ buyerId: 1, _id: -1 });
RequirementConversationSchema.index({ initiatorId: 1, _id: -1 });
