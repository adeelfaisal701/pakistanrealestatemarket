import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RateLimitBucketDocument = HydratedDocument<RateLimitBucket>;

@Schema({ collection: 'security_rate_limit_buckets', versionKey: false })
export class RateLimitBucket {
  @Prop({ required: true, type: String })
  _id: string;

  @Prop({ required: true, unique: true })
  key: string;

  @Prop({ required: true, min: 1 })
  count: number;

  @Prop({ required: true, type: Date, index: { expires: 0 } })
  expiresAt: Date;
}

export const RateLimitBucketSchema = SchemaFactory.createForClass(RateLimitBucket);
