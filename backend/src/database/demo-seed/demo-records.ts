import 'reflect-metadata';
import { createHash } from 'node:crypto';
import mongoose = require('mongoose');
import { User, UserSchema } from '../../modules/users/schemas/user.schema';
import { Agency, AgencySchema } from '../../modules/agencies/schemas/agency.schema';
import { Property, PropertySchema } from '../../modules/properties/schemas/property.schema';
import { PropertyAdvertisement, PropertyAdvertisementSchema } from '../../modules/properties/schemas/property-advertisement.schema';
import { PropertyAvailabilityEvent, PropertyAvailabilityEventSchema } from '../../modules/properties/schemas/property-availability-event.schema';
import { VerificationRequest, VerificationRequestSchema } from '../../modules/verification/verification.schema';
import { CreditTransaction, CreditTransactionSchema, CreditWallet, CreditWalletSchema } from '../../modules/promotions/schemas/listing-credit.schema';
import { TechnicianProfile, TechnicianProfileSchema } from '../../modules/maintenance/schemas/technician-profile.schema';
import { MaintenanceRequest, MaintenanceRequestSchema } from '../../modules/maintenance/schemas/maintenance-request.schema';
import { UserNotification, UserNotificationSchema } from '../../modules/notifications/schemas/user-notification.schema';
import { BuyerNotification, BuyerNotificationSchema } from '../../modules/buyer/schemas/buyer-notification.schema';
import { DevelopmentProject, DevelopmentProjectSchema } from '../../modules/projects/schemas/development-project.schema';
import { demoNamespace } from './demo-target';

export const demoSchemas = {
  accounts: [User.name, UserSchema],
  agencies: [Agency.name, AgencySchema],
  properties: [Property.name, PropertySchema],
  projects: [DevelopmentProject.name, DevelopmentProjectSchema],
  advertisements: [PropertyAdvertisement.name, PropertyAdvertisementSchema],
  availabilityEvents: [PropertyAvailabilityEvent.name, PropertyAvailabilityEventSchema],
  verifications: [VerificationRequest.name, VerificationRequestSchema],
  wallets: [CreditWallet.name, CreditWalletSchema],
  creditTransactions: [CreditTransaction.name, CreditTransactionSchema],
  technicianProfiles: [TechnicianProfile.name, TechnicianProfileSchema],
  maintenanceRequests: [MaintenanceRequest.name, MaintenanceRequestSchema],
  buyerNotifications: [BuyerNotification.name, BuyerNotificationSchema],
  notifications: [UserNotification.name, UserNotificationSchema],
} as const;

export type DemoKind = keyof typeof demoSchemas;
export type Fields = Record<string, unknown>;
export type DemoRow = { kind: DemoKind; key: string; fields: Fields & { _id: mongoose.Types.ObjectId }; match?: Fields };

export const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const demoId = (kind: DemoKind, key: string) =>
  new mongoose.Types.ObjectId(hash([demoNamespace, kind, key].join(':')).slice(0, 24));
export const demoUuid = (key: string) => {
  const hex = hash(demoNamespace + ':' + key).slice(0, 32);
  return [hex.slice(0, 8), hex.slice(8, 12), '4' + hex.slice(13, 16), '8' + hex.slice(17, 20), hex.slice(20)].join('-');
};

export function row(kind: DemoKind, key: string, fields: Fields, match?: Fields): DemoRow {
  return { kind, key, fields: { ...fields, _id: demoId(kind, key) }, match };
}

export function demoModels(connection: mongoose.Connection) {
  return Object.fromEntries(Object.entries(demoSchemas).map(([kind, [name, schema]]) =>
    [kind, connection.model<Fields>(name, schema as unknown as mongoose.Schema<Fields>)])) as Record<DemoKind, mongoose.Model<Fields>>;
}

export async function validateRows(rows: DemoRow[], models: ReturnType<typeof demoModels>): Promise<DemoRow[]> {
  const seen = new Set<string>();
  return Promise.all(rows.map(async item => {
    const id = String(item.fields._id);
    if (seen.has(id)) throw new Error('Duplicate fixture id for ' + item.kind + '/' + item.key);
    seen.add(id);
    const document = new models[item.kind](item.fields);
    await document.validate();
    return { ...item, fields: { ...document.toObject<Fields>({ depopulate: true, flattenMaps: true }), _id: item.fields._id } };
  }));
}
