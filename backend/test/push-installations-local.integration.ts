import assert = require('node:assert/strict');
import { test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import { PushInstallationsService } from '../src/modules/notifications/push-installations.service';
import { PushInstallation, PushInstallationSchema } from '../src/modules/notifications/schemas/push-installation.schema';
import { PushDelivery, PushDeliverySchema } from '../src/modules/notifications/schemas/push-delivery.schema';
import { PushDeliveryService } from '../src/modules/notifications/push-delivery.service';
import { ExpoPushTransport } from '../src/modules/notifications/expo-push.transport';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { UserNotification, UserNotificationSchema } from '../src/modules/notifications/schemas/user-notification.schema';
import { BuyerNotification, BuyerNotificationSchema, BuyerNotificationType } from '../src/modules/buyer/schemas/buyer-notification.schema';
import { AgentVerificationStatus, User, UserRole, UserSchema } from '../src/modules/users/schemas/user.schema';
import { BuyerProfile, BuyerProfileSchema } from '../src/modules/buyer/schemas/buyer-profile.schema';
import { SavedSearch, SavedSearchSchema } from '../src/modules/buyer/schemas/saved-search.schema';
import { Property, PropertySchema } from '../src/modules/properties/schemas/property.schema';
import { ClientRequirement, RequirementPurpose } from '../src/modules/requirements/schemas/client-requirement.schema';
import { MarketplaceNotificationAudience } from '../src/modules/notifications/marketplace-notification-audience.service';
import { PushInboxService } from '../src/modules/notifications/push-inbox.service';
import { MaintenanceRequest, MaintenanceRequestSchema } from '../src/modules/maintenance/schemas/maintenance-request.schema';
import { MaintenanceStatus } from '../src/modules/maintenance/maintenance.constants';

test('installation ownership, revision fences and delivery uniqueness on dedicated local MongoDB', async () => {
  const connection = await mongoose.createConnection(
    'mongodb://127.0.0.1:27148',
    { dbName: `gharsafar_push_test_${new Types.ObjectId().toHexString()}`, serverSelectionTimeoutMS: 5000 },
  ).asPromise();
  try {
    const installations = connection.model(PushInstallation.name, PushInstallationSchema);
    const deliveries = connection.model(PushDelivery.name, PushDeliverySchema);
    await Promise.all([installations.init(), deliveries.init()]);
    const service = new PushInstallationsService(installations);
    const first = new Types.ObjectId().toHexString();
    const second = new Types.ObjectId().toHexString();
    const token = 'ExpoPushToken[local_fixture_token_001]';
    await assert.rejects(service.register(first, 'admin', token), { status: 403 });
    const proof = await service.register(first, 'buyer', token);
    assert.equal((await installations.findById(proof.installationId))?.active, false);
    await assert.rejects(service.register(second, 'buyer', token), { status: 409 });
    const active = await service.register(first, 'buyer', token, { ...proof, revision: 2 });
    assert.equal((await installations.findById(proof.installationId))?.active, true);
    await service.revoke({ ...active, revision: 3 });
    assert.equal((await installations.findById(proof.installationId))?.active, false);
    await assert.rejects(service.register(first, 'buyer', token, active), { status: 409 });
    await service.register(second, 'technician', token, { ...active, revision: 4 });
    await service.revoke({ ...active, revision: 3 });
    await service.disableRejected(new Types.ObjectId(proof.installationId), token, 2);
    const rebound = await installations.findById(proof.installationId);
    assert.equal(rebound?.userId.toHexString(), second);
    assert.equal(rebound?.active, true);
    assert.equal(await installations.countDocuments(), 1);
    assert.equal(rebound?.token, undefined);

    const delivery = {
      feed: 'user', notificationId: new Types.ObjectId(), eventKey: 'test-event', installationId: rebound?._id,
      userId: second, status: 'pending', nextAttemptAt: new Date(), expiresAt: new Date(Date.now() + 3600000),
    };
    await deliveries.create(delivery);
    await assert.rejects(deliveries.create(delivery), { code: 11000 });
  } finally {
    await connection.dropDatabase();
    await connection.close();
  }
});

test('both persistent feeds fan out once per eligible device and record Expo receipts', async () => {
  const connection = await mongoose.createConnection('mongodb://127.0.0.1:27148', {
    dbName: `gharsafar_push_test_${new Types.ObjectId().toHexString()}`, serverSelectionTimeoutMS: 5000,
  }).asPromise();
  const previous = process.env.PUSH_DELIVERY_ENABLED;
  process.env.PUSH_DELIVERY_ENABLED = '1';
  try {
    const installations = connection.model<PushInstallation>(PushInstallation.name, PushInstallationSchema);
    const deliveries = connection.model<PushDelivery>(PushDelivery.name, PushDeliverySchema);
    const users = connection.model<User>(User.name, UserSchema);
    const userFeed = connection.model<UserNotification>(UserNotification.name, UserNotificationSchema);
    const buyerFeed = connection.model<BuyerNotification>(BuyerNotification.name, BuyerNotificationSchema);
    const requests = connection.model<MaintenanceRequest>(MaintenanceRequest.name, MaintenanceRequestSchema);
    await Promise.all([installations.init(), deliveries.init(), users.init(), userFeed.init(), buyerFeed.init()]);
    const [buyer, technician, admin] = await Promise.all([UserRole.BUYER, UserRole.TECHNICIAN, UserRole.ADMIN].map(role =>
      users.create({ name: role, email: `${role}@example.test`, passwordHash: 'fixture', role }),
    ));
    const installationService = new PushInstallationsService(installations);
    for (const [account, label] of [[buyer, 'buyer'], [technician, 'tech'], [buyer, 'buyer2']] as const) {
      const token = `ExpoPushToken[local_${label}_device]`;
      const proof = await installationService.register(String(account._id), account.role, token);
      await installationService.register(String(account._id), account.role, token, { ...proof, revision: 2 });
    }
    const notificationService = new NotificationsService(userFeed, users);
    const requestId = new Types.ObjectId();
    await requests.collection.insertOne({ _id: requestId, technicianId: technician._id, status: MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE });
    const jobOffer = {
      type: 'maintenance.job_offer', title: 'Job offer', message: 'Private address', pushJobSummary: 'PC-123 · Plumbing',
      dedupeKey: 'job-offer-once', entityId: String(requestId),
    };
    await notificationService.notifyUser(String(technician._id), jobOffer);
    await notificationService.notifyUser(String(technician._id), jobOffer);
    await notificationService.notifyUser(String(admin._id), jobOffer);
    const occurredAt = new Date();
    const propertyId = new Types.ObjectId();
    for (const index of [1, 2]) {
      await buyerFeed.create({
        buyerId: buyer._id, type: BuyerNotificationType.PROPERTY_PUBLISHED, propertyId,
        savedSearchId: new Types.ObjectId(), title: 'Property', message: 'Public fixture', occurredAt, dedupeKey: `saved:${index}`,
      });
    }
    class TestTransport extends ExpoPushTransport {
      readonly sent: Array<Record<string, unknown>> = [];
      override async send(body: Record<string, unknown>) {
        this.sent.push(body);
        return { status: 'ok' as const, id: `ticket-${this.sent.length}` };
      }
      override async receipt(ticketId: string) {
        return ticketId === 'ticket-1'
          ? { status: 'error' as const, details: { error: 'DeviceNotRegistered' } }
          : { status: 'ok' as const };
      }
    }
    const expo = new TestTransport();
    const worker = new PushDeliveryService(userFeed, buyerFeed, installations, deliveries, users, requests, installationService, expo);
    await worker.runOnce();
    await worker.runOnce();
    assert.equal(expo.sent.length, 3);
    const jobPayload = expo.sent.find(item => item.title === 'New Property Care Job Offer');
    assert.equal(jobPayload?.body, 'PC-123 · Plumbing');
    assert.equal(jobPayload?.to, 'ExpoPushToken[local_tech_device]');
    assert.equal(JSON.stringify(expo.sent).includes('Private address'), false);
    assert.equal(await userFeed.countDocuments({ userId: technician._id }), 1);
    assert.equal(await buyerFeed.countDocuments(), 2);
    await deliveries.updateMany({}, { $set: { nextAttemptAt: new Date(0) } });
    await worker.runOnce();
    assert.equal(await deliveries.countDocuments({ status: 'delivered' }), 2);
    assert.equal(await deliveries.countDocuments({ status: 'failed', lastError: 'device_not_registered' }), 1);
    assert.equal(await installations.countDocuments({ active: false }), 1);

    const searches = connection.model<SavedSearch>(SavedSearch.name, SavedSearchSchema);
    const profiles = connection.model<BuyerProfile>(BuyerProfile.name, BuyerProfileSchema);
    const properties = connection.model<Property>(Property.name, PropertySchema);
    const [matchedAgent, otherAgent, otherBuyer] = await users.create([
      { role: 'agent', name: 'A', email: 'a@example.test', passwordHash: 'fixture', isVerified: true, verificationStatus: AgentVerificationStatus.VERIFIED },
      { role: 'agent', name: 'B', email: 'b@example.test', passwordHash: 'fixture', isVerified: true, verificationStatus: AgentVerificationStatus.VERIFIED },
      { role: 'buyer', name: 'C', email: 'c@example.test', passwordHash: 'fixture' },
    ]);
    await properties.collection.insertMany([
      { agentId: matchedAgent._id, location: { city: 'Lahore', area: 'Model Town' }, propertyType: 'House', purpose: 'Sale', status: 'published', inventoryStatus: 'available' },
      { agentId: otherAgent._id, location: { city: 'Karachi', area: 'Model Town' }, propertyType: 'House', purpose: 'Sale', status: 'published', inventoryStatus: 'available' },
    ]);
    for (const [account, city] of [[buyer, 'Lahore'], [otherBuyer, 'Karachi']] as const) {
      await searches.create({ buyerId: account._id, name: city, filters: { city, propertyType: 'House' }, frequency: 'instant', alertsEnabled: true });
    }
    const audience = new MarketplaceNotificationAudience(searches, profiles, buyerFeed, properties, users, notificationService);
    await audience.requirement(String(new Types.ObjectId()), {
      location: { city: 'Lahore', area: 'Model Town' }, propertyType: 'House', purpose: RequirementPurpose.BUY,
    } as ClientRequirement);
    const projectId = String(new Types.ObjectId());
    const project = { slug: 'fixture-project', location: 'Model Town, Lahore', projectType: 'House', categories: [] };
    await audience.project(projectId, project);
    await audience.project(projectId, project);
    assert.equal(await userFeed.countDocuments({ userId: matchedAgent._id, type: 'marketplace.requirement_published' }), 1);
    assert.equal(await userFeed.countDocuments({ userId: otherAgent._id }), 0);
    const projectAlert = await buyerFeed.findOne({ buyerId: buyer._id, type: BuyerNotificationType.PROJECT_PUBLISHED }).orFail();
    assert.equal(await buyerFeed.countDocuments({ type: BuyerNotificationType.PROJECT_PUBLISHED }), 1);
    const inbox = new PushInboxService(userFeed, buyerFeed);
    await assert.rejects(inbox.open(String(otherBuyer._id), 'buyer', 'buyer', String(projectAlert._id)), { status: 404 });
    await assert.rejects(inbox.open(String(admin._id), 'admin', 'buyer', String(projectAlert._id)), { status: 404 });
    assert.equal((await buyerFeed.findById(projectAlert._id))?.readAt, null);
    const opened = await inbox.open(String(buyer._id), 'buyer', 'buyer', String(projectAlert._id));
    assert.equal('projectSlug' in opened && opened.projectSlug, 'fixture-project');
    assert.ok((await buyerFeed.findById(projectAlert._id))?.readAt);
  } finally {
    if (previous === undefined) delete process.env.PUSH_DELIVERY_ENABLED;
    else process.env.PUSH_DELIVERY_ENABLED = previous;
    await connection.dropDatabase();
    await connection.close();
  }
});
