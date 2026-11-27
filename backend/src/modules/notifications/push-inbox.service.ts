import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BuyerNotification } from '../buyer/schemas/buyer-notification.schema';
import { UserNotification } from './schemas/user-notification.schema';
import { pushPayload } from './push-payload';

@Injectable()
export class PushInboxService {
  constructor(
    @InjectModel(UserNotification.name) private readonly notifications: Model<UserNotification>,
    @InjectModel(BuyerNotification.name) private readonly buyerNotifications: Model<BuyerNotification>,
  ) {}

  async open(userId: string, role: string, feed: string, id: string) {
    const owner = new Types.ObjectId(userId);
    if (feed === 'buyer' && role === 'buyer') {
      const filter = { _id: id, buyerId: owner };
      const record = await this.buyerNotifications.findOne(filter)
        .select('type propertyId projectSlug conversationId requirementId offerId').lean().exec();
      if (record && pushPayload('buyer', id, record.type)) {
        await this.buyerNotifications.updateOne({ ...filter, readAt: null }, { $set: { readAt: new Date() } }).exec();
        return {
          id, type: record.type, propertyId: record.propertyId ? String(record.propertyId) : null,
          projectSlug: record.projectSlug ?? null,
          conversationId: record.conversationId ? String(record.conversationId) : null,
          requirementId: record.requirementId ? String(record.requirementId) : null,
          offerId: record.offerId ? String(record.offerId) : null,
        };
      }
    }
    if (feed === 'user' && ['buyer', 'agent', 'technician'].includes(role)) {
      const filter = { _id: id, userId: owner };
      const record = await this.notifications.findOne(filter).select('type link').lean().exec();
      if (record && pushPayload('user', id, record.type)) {
        await this.notifications.updateOne({ ...filter, readAt: null }, { $set: { readAt: new Date() } }).exec();
        return { id, type: record.type, link: record.link ?? null };
      }
    }
    throw new NotFoundException('Notification not found.');
  }
}
