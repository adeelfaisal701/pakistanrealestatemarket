import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import {
  creditAccountKinds, creditOperations, listingPackageKeys, MAX_CREDIT_BALANCE,
  type CreditAccountKind, type CreditOperation, type ListingPackage,
} from '../listing-credit.constants';

@Schema({ timestamps: true })
export class CreditWallet {
  @Prop({ required: true, enum: creditAccountKinds }) kind: CreditAccountKind;
  @Prop({ type: Types.ObjectId, required: true }) accountId: Types.ObjectId;
  @Prop({ type: Number, required: true, default: 0, min: 0, max: MAX_CREDIT_BALANCE }) balance: number;
  @Prop({ type: Types.ObjectId, ref: 'User' }) managerId?: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User' }) managerAssignedBy?: Types.ObjectId;
}
export const CreditWalletSchema = SchemaFactory.createForClass(CreditWallet);
CreditWalletSchema.index({ kind: 1, accountId: 1 }, { unique: true });
CreditWalletSchema.index({ managerId: 1, kind: 1 });

@Schema({ versionKey: false })
export class CreditTransaction {
  @Prop({ required: true, enum: creditAccountKinds, immutable: true }) kind: CreditAccountKind;
  @Prop({ type: Types.ObjectId, required: true, immutable: true }) accountId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, immutable: true }) actorId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, immutable: true }) recipientId: Types.ObjectId;
  @Prop({ required: true, enum: creditOperations, immutable: true }) operation: CreditOperation;
  @Prop({ required: true, immutable: true }) amount: number;
  @Prop({ required: true, immutable: true }) balanceBefore: number;
  @Prop({ required: true, immutable: true }) balanceAfter: number;
  @Prop({ required: true, immutable: true }) reason: string;
  @Prop({ required: true, immutable: true }) key: string;
  @Prop({ required: true, immutable: true }) fingerprint: string;
  @Prop({ type: Date, required: true, immutable: true }) occurredAt: Date;
  @Prop({ type: Types.ObjectId, ref: 'PropertyAdvertisement', immutable: true }) advertisementId?: Types.ObjectId;
  @Prop({ type: String, enum: listingPackageKeys, immutable: true }) package?: ListingPackage;
  @Prop({ type: Types.ObjectId, ref: 'CreditTransaction', immutable: true }) originalTransactionId?: Types.ObjectId;
  @Prop({ type: Date, immutable: true }) promotionExpiresAt?: Date;
}
export const CreditTransactionSchema = SchemaFactory.createForClass(CreditTransaction);
CreditTransactionSchema.index({ actorId: 1, key: 1 }, { unique: true });
CreditTransactionSchema.index({ kind: 1, accountId: 1, occurredAt: -1, _id: -1 });

@Schema({ timestamps: true })
export class ListingPackageSettings {
  @Prop({ required: true, enum: listingPackageKeys }) package: ListingPackage;
  @Prop({ required: true, type: Number, min: 1, max: MAX_CREDIT_BALANCE }) cost: number;
  @Prop({ required: true, default: false }) active: boolean;
  @Prop({ required: true, default: 1 }) version: number;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) updatedBy: Types.ObjectId;
}
export const ListingPackageSettingsSchema = SchemaFactory.createForClass(ListingPackageSettings);
ListingPackageSettingsSchema.index({ package: 1 }, { unique: true });
