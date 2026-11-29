import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ListingAiDraftDocument = ListingAiDraft & Document;

/**
 * Short-lived, private record of an assist request.  Images deliberately are
 * not retained here: they remain in request memory until the provider call
 * finishes and are only saved to property storage after agent approval.
 */
@Schema({ timestamps: true })
export class ListingAiDraft {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  agentId: Types.ObjectId;

  @Prop({ required: true, enum: ['pending', 'provider_unavailable', 'completed', 'failed'] })
  status: string;

  @Prop({ type: Object, required: true })
  facts: Record<string, unknown>;

  @Prop({ type: [String], default: [] })
  imageChecksums: string[];

  @Prop({ type: Object })
  suggestions?: Record<string, unknown>;

  @Prop({ type: String, maxlength: 300 })
  failureReason?: string;

  @Prop({ type: Date, required: true, expires: 0, index: true })
  expiresAt: Date;
}

export const ListingAiDraftSchema = SchemaFactory.createForClass(ListingAiDraft);
