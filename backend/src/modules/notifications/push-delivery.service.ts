import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BuyerNotification } from '../buyer/schemas/buyer-notification.schema';
import { MaintenanceRequest } from '../maintenance/schemas/maintenance-request.schema';
import { MaintenanceStatus } from '../maintenance/maintenance.constants';
import { User, UserAccountStatus, UserRole } from '../users/schemas/user.schema';
import { ExpoPushTransport, PushTransportError } from './expo-push.transport';
import { PushInstallationsService } from './push-installations.service';
import { pushPayload } from './push-payload';
import { PushDelivery, PushFeed } from './schemas/push-delivery.schema';
import { PushInstallation } from './schemas/push-installation.schema';
import { UserNotification } from './schemas/user-notification.schema';

const minute = 60_000;
const day = 24 * 60 * minute;
const mobileRoles = [UserRole.BUYER, UserRole.AGENT, UserRole.TECHNICIAN];

@Injectable()
export class PushDeliveryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PushDeliveryService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    @InjectModel(UserNotification.name) private readonly userNotifications: Model<UserNotification>,
    @InjectModel(BuyerNotification.name) private readonly buyerNotifications: Model<BuyerNotification>,
    @InjectModel(PushInstallation.name) private readonly installations: Model<PushInstallation>,
    @InjectModel(PushDelivery.name) private readonly deliveries: Model<PushDelivery>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(MaintenanceRequest.name) private readonly requests: Model<MaintenanceRequest>,
    private readonly installationService: PushInstallationsService,
    private readonly expo: ExpoPushTransport,
  ) {}

  onModuleInit() {
    if (process.env.PUSH_DELIVERY_ENABLED !== '1') return;
    this.timer = setInterval(() => void this.runOnce(), 10000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async runOnce() {
    if (this.running) return;
    this.running = true;
    try {
      const now = new Date();
      await this.deliveries.updateMany(
        { status: 'sending', nextAttemptAt: { $lte: now } },
        { $set: { status: 'failed', lastError: 'send_outcome_unknown' } },
      ).exec();
      await this.expandFeeds(now);
      for (let count = 0; count < 50 && await this.sendOne(); count++) { /* bounded worker batch */ }
      for (let count = 0; count < 50 && await this.receiptOne(); count++) { /* bounded worker batch */ }
    } catch {
      this.logger.warn('Push delivery worker could not complete its current batch.');
    } finally {
      this.running = false;
    }
  }

  private async expandFeeds(now: Date) {
    const filter = { pushPending: true };
    const [general, buyer] = await Promise.all([
      this.userNotifications.find(filter).sort({ occurredAt: 1 }).limit(100).lean().exec(),
      this.buyerNotifications.find(filter).sort({ occurredAt: 1 }).limit(100).lean().exec(),
    ]);
    for (const record of general) {
      await this.expand('user', record._id, record.userId, record.type, record.occurredAt, String(record._id), now);
      await this.userNotifications.updateOne({ _id: record._id }, { $unset: { pushPending: '' } }).exec();
    }
    for (const record of buyer) {
      const key = record.savedSearchId && record.propertyId
        ? `${record.type}:${record.propertyId}:${record.occurredAt.toISOString()}`
        : String(record._id);
      await this.expand('buyer', record._id, record.buyerId, record.type, record.occurredAt, key, now);
      await this.buyerNotifications.updateOne({ _id: record._id }, { $unset: { pushPending: '' } }).exec();
    }
  }

  private async expand(
    feed: PushFeed, id: Types.ObjectId, userId: Types.ObjectId, type: string, occurredAt: Date, eventKey: string, now: Date,
  ) {
    if (now.getTime() - occurredAt.getTime() > day || !pushPayload(feed, String(id), type)) return;
    if (!await this.allowedUser(userId, feed)) return;
    const installations = await this.installations.find({ userId, active: true, expiresAt: { $gt: now } })
      .select('_id').lean().exec();
    for (const installation of installations) {
      const key = { feed, eventKey: `${userId}:${eventKey}`, installationId: installation._id };
      try {
        await this.deliveries.updateOne(key, {
          $setOnInsert: { ...key, notificationId: id, userId, status: 'pending', nextAttemptAt: now, expiresAt: new Date(now.getTime() + 7 * day) },
        }, { upsert: true }).exec();
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
      }
    }
  }

  private allowedUser(userId: Types.ObjectId, feed: PushFeed) {
    return this.users.exists({
      _id: userId,
      role: { $in: feed === 'buyer' ? [UserRole.BUYER] : mobileRoles },
      accountStatus: { $nin: [UserAccountStatus.SUSPENDED, UserAccountStatus.DEACTIVATED] },
    }).exec();
  }

  private async sendOne() {
    const now = Date.now();
    const delivery = await this.deliveries.findOneAndUpdate(
      { status: 'pending', nextAttemptAt: { $lte: new Date(now) } },
      { $set: { status: 'sending', nextAttemptAt: new Date(now + minute) }, $inc: { attempts: 1 } },
      { sort: { nextAttemptAt: 1 }, new: true },
    ).lean().exec();
    if (!delivery) return false;
    const write = (fields: Partial<PushDelivery>) => this.deliveries.updateOne(
      { _id: delivery._id, status: 'sending' }, { $set: fields },
    ).exec();
    if (delivery.expiresAt.getTime() - now <= 6 * day) {
      await write({ status: 'failed', lastError: 'notification_expired' });
      return true;
    }
    const owner = delivery.userId;
    const installation = await this.installations.findOne({
      _id: delivery.installationId, userId: owner, active: true, expiresAt: { $gt: new Date() },
    }).select('+token').lean().exec();
    const record = delivery.feed === 'buyer'
      ? await this.buyerNotifications.findOne({ _id: delivery.notificationId, buyerId: owner }).select('+pushCategory').lean().exec()
      : await this.userNotifications.findOne({ _id: delivery.notificationId, userId: owner }).select('+pushJobSummary').lean().exec();
    const payload = record && pushPayload(
      delivery.feed, String(record._id), record.type,
      'pushJobSummary' in record ? record.pushJobSummary : undefined,
      'pushCategory' in record ? record.pushCategory : undefined,
    );
    if (!installation || !payload || !await this.allowedUser(owner, delivery.feed)) {
      await write({ status: 'failed', lastError: 'recipient_unavailable' });
      return true;
    }
    if (record?.type === 'maintenance.job_offer') {
      const requestId = 'entityId' in record ? record.entityId : undefined;
      const stillOffered = requestId && Types.ObjectId.isValid(requestId) && await this.requests.exists({
        _id: requestId, technicianId: owner, status: MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE,
      }).exec();
      if (!stillOffered) {
        await write({ status: 'failed', lastError: 'offer_no_longer_current' });
        return true;
      }
    }
    try {
      const ticket = await this.expo.send({ ...payload, to: installation.token });
      if (ticket.status === 'ok' && ticket.id) {
        await write({ status: 'ticketed', ticketId: ticket.id, installationRevision: installation.revision, nextAttemptAt: new Date(Date.now() + 15 * minute) });
      } else if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
        await this.installationService.disableRejected(installation._id, installation.token, installation.revision);
        await write({ status: 'failed', lastError: 'device_not_registered' });
      } else if (ticket.status === 'error' && ticket.details?.error === 'MessageRateExceeded' && delivery.attempts < 3) {
        await write({ status: 'pending', nextAttemptAt: new Date(Date.now() + delivery.attempts * minute) });
      } else {
        await write({ status: 'failed', lastError: 'ticket_rejected' });
      }
    } catch (error) {
      if (error instanceof PushTransportError && error.retryable && delivery.attempts < 3) {
        await write({ status: 'pending', nextAttemptAt: new Date(Date.now() + delivery.attempts * minute) });
      } else {
        await write({ status: 'failed', lastError: 'send_outcome_unknown' });
      }
    }
    return true;
  }

  private async receiptOne() {
    const delivery = await this.deliveries.findOneAndUpdate(
      { status: 'ticketed', nextAttemptAt: { $lte: new Date() } },
      { $set: { nextAttemptAt: new Date(Date.now() + 5 * minute) } },
      { sort: { nextAttemptAt: 1 }, new: true },
    ).lean().exec();
    if (!delivery?.ticketId) return false;
    const write = (fields: Partial<PushDelivery>) => this.deliveries.updateOne(
      { _id: delivery._id, status: 'ticketed' }, { $set: fields },
    ).exec();
    if (delivery.expiresAt.getTime() - Date.now() <= 6 * day) {
      await write({ status: 'failed', lastError: 'receipt_expired' });
      return true;
    }
    const receipt = await this.expo.receipt(delivery.ticketId).catch(() => undefined);
    if (!receipt) return true;
    if (receipt.status === 'ok') await write({ status: 'delivered' });
    else {
      if (receipt.details?.error === 'DeviceNotRegistered' && delivery.installationRevision !== undefined) {
        const installation = await this.installations.findById(delivery.installationId).select('+token').lean().exec();
        if (installation) {
          await this.installationService.disableRejected(installation._id, installation.token, delivery.installationRevision);
        }
      }
      await write({ status: 'failed', lastError: receipt.details?.error === 'DeviceNotRegistered' ? 'device_not_registered' : 'receipt_rejected' });
    }
    return true;
  }
}
