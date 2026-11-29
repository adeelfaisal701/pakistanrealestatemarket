import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { VerificationProfile } from './verification-identity';

export const verificationKinds = ['agent', 'agency'] as const;
export type VerificationKind = typeof verificationKinds[number];
export const verificationStatuses = ['not_submitted', 'pending', 'verified', 'rejected'] as const;
export type VerificationStatus = typeof verificationStatuses[number];

@Schema({ _id: false })
export class VerificationAttempt {
  @Prop({ required: true }) revision: number;
  @Prop({ required: true }) name: string;
  @Prop({ required: true }) information: string;
  @Prop({ type: Object }) profile?: Omit<VerificationProfile, 'name'>;
  @Prop({ required: true }) filename: string;
  @Prop({ required: true }) submittedAt: Date;
  @Prop({ type: String, enum: ['verified', 'rejected'] }) decision?: 'verified' | 'rejected';
  @Prop({ type: Date }) reviewedAt?: Date;
  @Prop({ type: Types.ObjectId, ref: 'User' }) reviewerId?: Types.ObjectId;
  @Prop({ type: String }) reason?: string;
}

@Schema({ timestamps: true })
export class VerificationRequest {
  @Prop({ required: true, enum: verificationKinds }) kind: VerificationKind;
  @Prop({ type: Types.ObjectId, required: true }) subjectId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) applicantId: Types.ObjectId;
  @Prop({ required: true, enum: verificationStatuses }) status: VerificationStatus;
  @Prop({ required: true, default: 0 }) revision: number;
  @Prop({ type: String }) identityDigest?: string;
  @Prop({ type: [SchemaFactory.createForClass(VerificationAttempt)], select: false, default: [] })
  attempts: VerificationAttempt[];
}

export const VerificationRequestSchema = SchemaFactory.createForClass(VerificationRequest);
VerificationRequestSchema.index({ kind: 1, subjectId: 1 }, { unique: true });
VerificationRequestSchema.index({ status: 1, kind: 1, updatedAt: -1, _id: -1 });
VerificationRequestSchema.index({ status: 1, updatedAt: -1, _id: -1 });
