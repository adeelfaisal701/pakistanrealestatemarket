import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { PropertiesService } from '../src/modules/properties/properties.service';
import {
  PropertyAdvertisementStatus,
} from '../src/modules/properties/schemas/property-advertisement.schema';
import {
  PropertyAnalyticsEventType,
} from '../src/modules/properties/schemas/property-analytics-event.schema';
import { PropertyAnalyticsEventSchema } from '../src/modules/properties/schemas/property-analytics-event.schema';
import {
  PropertyAnalyticsDeduplication,
  PropertyAnalyticsDeduplicationSchema,
} from '../src/modules/properties/schemas/property-analytics-deduplication.schema';
import { PropertyStatus } from '../src/modules/properties/schemas/property.schema';
import { buildPropertySearchFilter } from '../src/modules/buyer/buyer-search.utils';
import { LISTING_VALIDITY_MS, publicationDates } from '../src/modules/properties/property-availability';

function query<T>(value: T) {
  const result: Record<string, unknown> = {
    select: () => result,
    allowDiskUse: () => result,
    lean: () => result,
    populate: () => result,
    sort: () => result,
    skip: () => result,
    limit: () => result,
    exec: async () => value,
  };
  return result;
}

function makeService(overrides: {
  property?: Record<string, unknown>;
  advertisements?: Record<string, unknown>;
  events?: Record<string, unknown>;
} = {}) {
  const propertyId = new Types.ObjectId();
  const agentId = new Types.ObjectId();
  const property = overrides.property ?? {
    _id: propertyId,
    title: 'Private home',
    agentId,
    status: PropertyStatus.AVAILABLE,
    inventoryStatus: 'available',
    images: ['https://images.example.test/home.jpg'],
    createdAt: new Date('2026-10-30T09:00:00.000Z'),
  };
  const propertyModel = {
    collection: { name: 'properties' },
    hydrate: (row: unknown) => row,
    aggregate: (_pipeline: import('mongoose').PipelineStage[]) => query([{ data: [property], counts: [{ total: 1 }] }]),
    populate: async (rows: Record<string, unknown>[]) => rows,
    findById: () => query(property),
    findOne: () => query(property),
    find: (_filter?: unknown) => query([property]),
    countDocuments: () => query(1),
    updateOne: (_filter?: unknown, _update?: Record<string, unknown>) => query({ modifiedCount: 1 }),
    findOneAndUpdate: (_filter?: unknown, _update?: Record<string, unknown>) => query(property),
  };
  const advertisementsModel = {
    collection: { name: 'propertyadvertisements' },
    updateOne: (_filter?: unknown, _update?: Record<string, unknown>) => query({ upsertedCount: 1 }),
    findOne: () => query(null),
    find: (_filter?: unknown) => query([]),
    findOneAndUpdate: (_filter?: unknown, _update?: Record<string, unknown>) => query(null),
    findByIdAndUpdate: () => query(null),
    findById: () => query(null),
    exists: () => query(null),
    create: async (data: Record<string, unknown>) => data,
  };
  const locationShareModel = {
    updateMany: (_filter?: unknown, _update?: Record<string, unknown>) =>
      query({ modifiedCount: 0 }),
  };
  const analyticsDeduplicationModel = {
    findOneAndUpdate: () => query({}),
    deleteOne: () => query({ deletedCount: 1 }),
  };
  const eventsModel = {
    countDocuments: () => query(0),
    exists: () => query(null),
    create: async (data: Record<string, unknown>) => data,
    find: () => query([]),
    ...overrides.events,
  };
  const service = new PropertiesService(
    propertyModel as never,
    eventsModel as never,
    locationShareModel as never,
    {} as never,
    new ConfigService({ jwt: { secret: 'test-analytics-secret-key' } }),
    {} as never,
    advertisementsModel as never,
    undefined,
    undefined,
    undefined,
    analyticsDeduplicationModel as never,
  );
  return {
    service,
    property,
    propertyId,
    agentId,
    propertyModel,
    advertisementsModel,
    locationShareModel,
    analyticsDeduplicationModel,
    eventsModel,
  };
}

test('public Marketplace requires a current published advertisement for each listing', async () => {
  const state = makeService();
  let advertisementFilter: Record<string, unknown> | undefined;
  let propertyFilter: Record<string, unknown> | undefined;
  state.propertyModel.aggregate = (pipeline) => {
    const [propertyMatch, lookup] = pipeline as [import('mongoose').PipelineStage.Match, import('mongoose').PipelineStage.Lookup];
    propertyFilter = propertyMatch.$match;
    advertisementFilter = (lookup.$lookup.pipeline[0] as import('mongoose').PipelineStage.Match).$match;
    assert.equal(lookup.$lookup.localField, '_id');
    assert.equal(lookup.$lookup.foreignField, 'propertyId');
    assert.deepEqual(advertisementFilter.$expr, { $eq: ['$agentId', '$$owner'] });
    return query([]);
  };

  await state.service.findAll({ city: 'Lahore' } as never);
  assert.equal(advertisementFilter?.status, PropertyAdvertisementStatus.PUBLISHED);
  const [explicitExpiry, legacyExpiry] = advertisementFilter?.$or as [
    { expiresAt: { $gt: Date } },
    { expiresAt: { $exists: boolean }; publishedAt: { $gt: Date } },
  ];
  assert.equal(legacyExpiry.expiresAt.$exists, false);
  assert.equal(
    explicitExpiry.expiresAt.$gt.getTime() - legacyExpiry.publishedAt.$gt.getTime(),
    14 * 24 * 60 * 60 * 1000,
  );
  assert.equal(advertisementFilter?.expiredAt, null);
  assert.equal(propertyFilter?.status, PropertyStatus.PUBLISHED);
  assert.ok(propertyFilter?.['location.city']);
});

test('public property results expose the persisted lifetime view total', async () => {
  const state = makeService({
    property: {
      _id: new Types.ObjectId(),
      title: 'Private home',
      agentId: new Types.ObjectId(),
      status: PropertyStatus.PUBLISHED,
      inventoryStatus: 'available',
      images: [],
      viewsCount: 1247,
    },
  });

  const response = (await state.service.findAll({} as never)) as {
    data: Array<Record<string, unknown>>;
  };

  assert.equal(response.data[0].viewsCount, 1247);
});

test('public property results preserve the stored zero count when an ad has no views', async () => {
  const state = makeService({
    property: {
      _id: new Types.ObjectId(),
      title: 'Private home',
      agentId: new Types.ObjectId(),
      status: PropertyStatus.PUBLISHED,
      inventoryStatus: 'available',
      images: [],
      viewsCount: 0,
    },
  });
  const response = (await state.service.findAll({} as never)) as {
    data: Array<Record<string, unknown>>;
  };

  assert.equal(response.data[0].viewsCount, 0);
});

test('private inventory submission creates one linked pending ad and updates existing property', async () => {
  const state = makeService();
  let createdAdvertisement: Record<string, unknown> | undefined;
  state.advertisementsModel.findOne = () => query(null);
  state.advertisementsModel.findOneAndUpdate = (_filter: unknown, update: Record<string, unknown>) => {
    createdAdvertisement = update.$set as Record<string, unknown>;
    return query({
      _id: new Types.ObjectId(),
      propertyId: state.propertyId,
      agentId: state.agentId,
      status: PropertyAdvertisementStatus.PENDING_REVIEW,
    });
  };
  let propertyUpdate: Record<string, unknown> | undefined;
  state.propertyModel.updateOne = (_filter?: unknown, update?: Record<string, unknown>) => {
    propertyUpdate = update?.$set as Record<string, unknown>;
    return query({ modifiedCount: 1 });
  };

  const result = await state.service.submitForAdvertising(
    String(state.propertyId),
    { id: String(state.agentId), role: 'agent' },
  );

  assert.equal(result.status, PropertyAdvertisementStatus.PENDING_REVIEW);
  assert.equal(createdAdvertisement?.status, PropertyAdvertisementStatus.PENDING_REVIEW);
  assert.equal(propertyUpdate?.status, PropertyStatus.PENDING_APPROVAL);
  assert.equal(String((state.property as { _id: Types.ObjectId })._id), String(state.propertyId));
});

test('reserved inventory may enter review but remains unpublished', async () => {
  const state = makeService();
  Object.assign(state.property, {
    status: PropertyStatus.RESERVED,
    inventoryStatus: 'reserved',
  });
  let createdAdvertisement: Record<string, unknown> | undefined;
  state.advertisementsModel.findOne = () => query(null);
  state.advertisementsModel.findOneAndUpdate = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    createdAdvertisement = update.$set as Record<string, unknown>;
    return query({ status: PropertyAdvertisementStatus.PENDING_REVIEW });
  };
  let propertyStatus: unknown;
  state.propertyModel.updateOne = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    propertyStatus = (update.$set as Record<string, unknown>).status;
    return query({ modifiedCount: 1 });
  };

  const result = await state.service.submitForAdvertising(
    String(state.propertyId),
    { id: String(state.agentId), role: 'agent' },
  );

  assert.equal(result.status, PropertyAdvertisementStatus.PENDING_REVIEW);
  assert.equal(createdAdvertisement?.status, PropertyAdvertisementStatus.PENDING_REVIEW);
  assert.equal(propertyStatus, PropertyStatus.PENDING_APPROVAL);
  assert.notEqual(propertyStatus, PropertyStatus.PUBLISHED);
});

test('analytics events require a published property and advertisement and persist linked visitor events', async () => {
  const state = makeService({
    property: {
      _id: new Types.ObjectId(),
      agentId: new Types.ObjectId(),
      status: PropertyStatus.PUBLISHED,
    },
  });
  const ad = { _id: new Types.ObjectId(), status: PropertyAdvertisementStatus.PUBLISHED };
  state.advertisementsModel.updateOne = () => query({ upsertedCount: 0 });
  state.advertisementsModel.findOne = () => query(ad);
  let event: Record<string, unknown> | undefined;
  state.eventsModel.create = async (data: Record<string, unknown>) => {
    event = data;
    return data;
  };
  let viewsIncremented = 0;
  state.propertyModel.findOneAndUpdate = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    viewsIncremented += (update.$inc as { viewsCount: number }).viewsCount;
    return query({ viewsCount: 18 });
  };

  const result = await state.service.trackPublicEvent(
    String((state.property as { _id: Types.ObjectId })._id),
    PropertyAnalyticsEventType.PROPERTY_VIEW,
    '7981c8b0-bcc9-43f3-aea3-52f80f088718',
    'Mozilla/5.0',
    'cba82195-1042-4c12-9300-9c2c6e7c2d01',
  );

  assert.deepEqual(result, { tracked: true, viewsCount: 18 });
  assert.equal(event?.type, PropertyAnalyticsEventType.PROPERTY_VIEW);
  assert.equal(String(event?.advertisementId), String(ad._id));
  assert.equal(String(event?.agentId), String((state.property as { agentId: Types.ObjectId }).agentId));
  assert.equal(typeof event?.visitorHash, 'string');
  assert.equal(String(event?.visitorHash).includes('7981c8b0'), false);
  assert.equal(viewsIncremented, 1);
});

test('repeat page requests are idempotent per visit while the same visitor can generate new views', async () => {
  const state = makeService({
    property: {
      _id: new Types.ObjectId(),
      agentId: new Types.ObjectId(),
      status: PropertyStatus.PUBLISHED,
      viewsCount: 11,
    },
  });
  state.advertisementsModel.updateOne = () => query({ upsertedCount: 0 });
  state.advertisementsModel.findOne = () => query({
    _id: new Types.ObjectId(),
    status: PropertyAdvertisementStatus.PUBLISHED,
  });
  const eventKeys = new Set<string>();
  state.eventsModel.create = async (data: Record<string, unknown>) => {
    const key = String(data.dedupeKey);
    if (eventKeys.has(key)) {
      const error = new Error('Duplicate visit');
      Object.assign(error, { code: 11000 });
      throw error;
    }
    eventKeys.add(key);
    return data;
  };
  let increments = 0;
  state.propertyModel.findOneAndUpdate = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    increments += (update.$inc as { viewsCount: number }).viewsCount;
    (state.property as { viewsCount: number }).viewsCount += 1;
    return query(state.property);
  };

  const first = await state.service.trackPublicEvent(
    String((state.property as { _id: Types.ObjectId })._id),
    PropertyAnalyticsEventType.PROPERTY_VIEW,
    '7981c8b0-bcc9-43f3-aea3-52f80f088718',
    'Mozilla/5.0',
    'cba82195-1042-4c12-9300-9c2c6e7c2d01',
  );
  const duplicate = await state.service.trackPublicEvent(
    String((state.property as { _id: Types.ObjectId })._id),
    PropertyAnalyticsEventType.PROPERTY_VIEW,
    '7981c8b0-bcc9-43f3-aea3-52f80f088718',
    'Mozilla/5.0',
    'cba82195-1042-4c12-9300-9c2c6e7c2d01',
  );
  const second = await state.service.trackPublicEvent(
    String((state.property as { _id: Types.ObjectId })._id),
    PropertyAnalyticsEventType.PROPERTY_VIEW,
    '7981c8b0-bcc9-43f3-aea3-52f80f088718',
    'Mozilla/5.0',
    '8c3d3de8-7a9e-4d05-b5a3-4fcd2a2ee79d',
  );
  const third = await state.service.trackPublicEvent(
    String((state.property as { _id: Types.ObjectId })._id),
    PropertyAnalyticsEventType.PROPERTY_VIEW,
    '7981c8b0-bcc9-43f3-aea3-52f80f088718',
    'Mozilla/5.0',
    'fd0c0174-1bee-4f17-a639-3579024f3a5b',
  );

  assert.deepEqual(first, { tracked: true, viewsCount: 12 });
  assert.deepEqual(duplicate, { tracked: false, duplicate: true, viewsCount: 12 });
  assert.deepEqual(second, { tracked: true, viewsCount: 13 });
  assert.deepEqual(third, { tracked: true, viewsCount: 14 });
  assert.equal(increments, 3);
  await assert.rejects(
    state.service.trackPublicEvent(
      String((state.property as { _id: Types.ObjectId })._id),
      PropertyAnalyticsEventType.PROPERTY_VIEW,
      '7981c8b0-bcc9-43f3-aea3-52f80f088718',
      'Googlebot/2.1',
    ),
    /Automated requests/,
  );
});

test('analytics deduplication schemas declare atomic and expiry indexes', () => {
  const reservationIndexes = PropertyAnalyticsDeduplicationSchema.indexes();
  assert.ok(
    reservationIndexes.some(
      ([keys, options]) =>
        keys.key === 1 && options.unique === true,
    ),
  );
  assert.ok(
    reservationIndexes.some(
      ([keys, options]) =>
        keys.expiresAt === 1 && options.expireAfterSeconds === 0,
    ),
  );
  assert.ok(
    PropertyAnalyticsEventSchema.indexes().some(
      ([keys, options]) =>
        keys.dedupeKey === 1 && options.unique === true && options.sparse === true,
    ),
  );
  assert.equal(PropertyAnalyticsDeduplication.name, 'PropertyAnalyticsDeduplication');
});

test('simultaneous retries for one page view increment the stored count once', async () => {
  const state = makeService({
    property: {
      _id: new Types.ObjectId(),
      agentId: new Types.ObjectId(),
      status: PropertyStatus.PUBLISHED,
      viewsCount: 0,
    },
  });
  state.advertisementsModel.findOne = () => query({
    _id: new Types.ObjectId(),
    status: PropertyAdvertisementStatus.PUBLISHED,
  });
  const eventKeys = new Set<string>();
  state.eventsModel.create = async (data: Record<string, unknown>) => {
    const key = String(data.dedupeKey);
    if (eventKeys.has(key)) {
      const error = new Error('Duplicate reservation');
      Object.assign(error, { code: 11000 });
      throw error;
    }
    eventKeys.add(key);
    return data;
  };
  let increments = 0;
  state.propertyModel.findOneAndUpdate = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    increments += (update.$inc as { viewsCount: number }).viewsCount;
    (state.property as { viewsCount: number }).viewsCount += 1;
    return query(state.property);
  };
  const track = () =>
    state.service.trackPublicEvent(
      String(state.propertyId),
      PropertyAnalyticsEventType.PROPERTY_VIEW,
      'b6f7a201-1050-4b3b-b596-b4e51d303ffa',
      'Mozilla/5.0',
      'f02431c8-9680-48f4-9233-324aa041eb5f',
    );

  const results = await Promise.all([track(), track()]);

  assert.equal(increments, 1);
  assert.equal(results.filter((result) => result.tracked).length, 1);
  assert.equal(results.filter((result) => result.duplicate).length, 1);
});

test('simultaneous visits with distinct IDs atomically increment the same property', async () => {
  const state = makeService({
    property: {
      _id: new Types.ObjectId(),
      agentId: new Types.ObjectId(),
      status: PropertyStatus.PUBLISHED,
      viewsCount: 0,
    },
  });
  state.advertisementsModel.findOne = () => query({
    _id: new Types.ObjectId(),
    status: PropertyAdvertisementStatus.PUBLISHED,
  });
  state.eventsModel.create = async (data: Record<string, unknown>) => data;
  state.propertyModel.findOneAndUpdate = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    (state.property as { viewsCount: number }).viewsCount +=
      (update.$inc as { viewsCount: number }).viewsCount;
    return query(state.property);
  };

  const visitIds = [
    'f02431c8-9680-48f4-9233-324aa041eb5f',
    'cba82195-1042-4c12-9300-9c2c6e7c2d01',
    '8c3d3de8-7a9e-4d05-b5a3-4fcd2a2ee79d',
    'fd0c0174-1bee-4f17-a639-3579024f3a5b',
  ];
  const results = await Promise.all(
    visitIds.map((viewId) =>
      state.service.trackPublicEvent(
        String(state.propertyId),
        PropertyAnalyticsEventType.PROPERTY_VIEW,
        'b6f7a201-1050-4b3b-b596-b4e51d303ffa',
        'Mozilla/5.0',
        viewId,
      ),
    ),
  );

  assert.equal(results.filter((result) => result.tracked).length, visitIds.length);
  assert.equal((state.property as { viewsCount: number }).viewsCount, visitIds.length);
});

test('failed analytics event insertion releases its deduplication reservation', async () => {
  const state = makeService({
    property: {
      _id: new Types.ObjectId(),
      agentId: new Types.ObjectId(),
      status: PropertyStatus.PUBLISHED,
    },
  });
  state.advertisementsModel.findOne = () => query({
    _id: new Types.ObjectId(),
    status: PropertyAdvertisementStatus.PUBLISHED,
  });
  state.eventsModel.create = async () => {
    throw new Error('analytics write failed');
  };
  let released = false;
  state.analyticsDeduplicationModel.deleteOne = () => {
    released = true;
    return query({ deletedCount: 1 });
  };

  await assert.rejects(
    state.service.trackPublicEvent(
      String(state.propertyId),
      PropertyAnalyticsEventType.CALL_CLICK,
      'b6f7a201-1050-4b3b-b596-b4e51d303ffa',
      'Mozilla/5.0',
    ),
    /analytics write failed/,
  );
  assert.equal(released, true);
});

test('analytics aggregate event-backed views, unique reach, calls, and WhatsApp clicks', async () => {
  const agentId = new Types.ObjectId();
  const propertyId = new Types.ObjectId();
  const now = new Date();
  const events = [
    { propertyId, occurredAt: now, type: PropertyAnalyticsEventType.PROPERTY_VIEW, visitorHash: 'visitor-a' },
    { propertyId, occurredAt: now, type: PropertyAnalyticsEventType.PROPERTY_VIEW, visitorHash: 'visitor-a' },
    { propertyId, occurredAt: now, type: PropertyAnalyticsEventType.PROPERTY_VIEW, visitorHash: 'visitor-b' },
    { propertyId, occurredAt: now, type: PropertyAnalyticsEventType.CALL_CLICK },
    { propertyId, occurredAt: now, type: PropertyAnalyticsEventType.WHATSAPP_CLICK },
  ];
  const state = makeService({
    events: {
      find: () => query(events),
    },
  });
  state.propertyModel.find = () => query([{ _id: propertyId, title: 'Measured listing' }]);

  const analytics = await state.service.getAgentAnalytics(String(agentId), 1);
  assert.deepEqual(analytics.totals, {
    propertyViews: 3,
    peopleReached: 2,
    callClicks: 1,
    whatsappClicks: 1,
  });
  assert.equal(analytics.properties[0].propertyTitle, 'Measured listing');
});

test('listing and activity reads do not upsert legacy advertisements', async () => {
  const propertyId = new Types.ObjectId();
  const agentId = new Types.ObjectId();
  const state = makeService({
    property: {
      _id: propertyId,
      title: 'Published property',
      agentId,
      status: PropertyStatus.PUBLISHED,
      inventoryStatus: 'available',
      createdAt: new Date('2026-10-30T09:00:00.000Z'),
      toObject: () => ({
        _id: propertyId,
        title: 'Published property',
        agentId,
        status: PropertyStatus.PUBLISHED,
        inventoryStatus: 'available',
      }),
    },
  });
  let advertisementWrites = 0;
  state.advertisementsModel.updateOne = () => {
    advertisementWrites += 1;
    return query({ modifiedCount: 0, upsertedCount: 0 });
  };
  state.advertisementsModel.findOne = () => query({
    status: PropertyAdvertisementStatus.PUBLISHED,
    approvedAt: new Date('2026-10-30T09:00:00.000Z'),
    publishedAt: new Date(),
  });

  await state.service.findAll({ page: 1, limit: 10 } as never);
  await state.service.findById(String(propertyId));
  await state.service.findByAgent(String(agentId));
  await state.service.findAdvertisementsByAgent(String(agentId));
  await state.service.getAgentRecentActivity(String(agentId));

  assert.equal(advertisementWrites, 0);
});

test('public property and buyer search filters exclude archived inventory', async () => {
  const state = makeService();
  let publicFilter: Record<string, unknown> | undefined;
  state.propertyModel.aggregate = (pipeline) => {
    publicFilter = (pipeline[0] as import('mongoose').PipelineStage.Match).$match;
    return query([]);
  };

  await state.service.findAll({ page: 1, limit: 10 } as never);

  assert.deepEqual(publicFilter?.agentArchived, { $ne: true });
  assert.deepEqual(buildPropertySearchFilter({}).agentArchived, { $ne: true });
});

test('agent archive preserves property history, ends active advertising, and revokes location shares', async () => {
  const state = makeService();
  const property = state.property as {
    _id: Types.ObjectId;
    agentId: Types.ObjectId;
    agentArchived?: boolean;
  };
  let propertyUpdate: Record<string, unknown> | undefined;
  state.propertyModel.findOneAndUpdate = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    propertyUpdate = update.$set as Record<string, unknown>;
    return query({ ...property, ...propertyUpdate });
  };
  let advertisementUpdate: Record<string, unknown> | undefined;
  state.advertisementsModel.updateOne = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    advertisementUpdate = update.$set as Record<string, unknown>;
    return query({ modifiedCount: 1 });
  };
  let shareRevokedAt: unknown;
  state.locationShareModel.updateMany = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    shareRevokedAt = (update.$set as Record<string, unknown>).revokedAt;
    return query({ modifiedCount: 1 });
  };

  const result = await state.service.archive(
    String(state.propertyId),
    { id: String(state.agentId), role: 'agent' },
    'ARCHIVE PROPERTY',
  );

  assert.equal(result.archived, true);
  assert.equal(propertyUpdate?.agentArchived, true);
  assert.ok(propertyUpdate?.agentArchivedAt instanceof Date);
  assert.equal(
    advertisementUpdate?.status,
    PropertyAdvertisementStatus.ENDED,
  );
  assert.ok(advertisementUpdate?.endedAt instanceof Date);
  assert.ok(shareRevokedAt instanceof Date);
  assert.equal('deleteOne' in state.advertisementsModel, false);
  assert.equal('deleteMany' in state.eventsModel, false);
});

test('restore only unhides inventory and keeps advertising ended', async () => {
  const state = makeService();
  state.property.agentArchived = true;
  let propertyUpdate: Record<string, unknown> | undefined;
  state.propertyModel.findOneAndUpdate = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    propertyUpdate = update.$set as Record<string, unknown>;
    return query({ _id: state.propertyId });
  };
  let advertisementStatus: unknown;
  state.advertisementsModel.updateOne = (_filter: unknown, update: Record<string, unknown>) => {
    advertisementStatus = (update.$set as Record<string, unknown>).status;
    return query({ modifiedCount: 1 });
  };

  const result = await state.service.restore(
    String(state.propertyId),
    { id: String(state.agentId), role: 'agent' },
    'RESTORE PROPERTY',
  );

  assert.equal(result.archived, false);
  assert.equal(propertyUpdate?.agentArchived, false);
  assert.equal(advertisementStatus, PropertyAdvertisementStatus.ENDED);
});

test('rejecting an approved advertisement clears approval timestamps and blocks resuming it', async () => {
  const state = makeService();
  const property = state.property as { _id: Types.ObjectId; agentId: Types.ObjectId };
  const approvedAt = new Date('2026-10-30T09:00:00.000Z');
  const advertisement = {
    _id: new Types.ObjectId(),
    propertyId: property._id,
    agentId: property.agentId,
    status: PropertyAdvertisementStatus.PUBLISHED,
    approvedAt,
    publishedAt: approvedAt,
  };
  state.propertyModel.findById = () => query(property);
  state.advertisementsModel.updateOne = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    Object.assign(advertisement, update.$set);
    for (const key of Object.keys(update.$unset as Record<string, unknown>)) {
      delete (advertisement as Record<string, unknown>)[key];
    }
    return query({ modifiedCount: 1 });
  };
  await state.service.syncAdvertisementModeration(
    String(property._id),
    PropertyStatus.REJECTED,
    'Rejected in review',
    String(new Types.ObjectId()),
    new Date(),
  );
  assert.equal(advertisement.status, PropertyAdvertisementStatus.REJECTED);
  assert.equal(advertisement.approvedAt, undefined);
  assert.equal(advertisement.publishedAt, undefined);

  state.advertisementsModel.findById = () => query(advertisement);
  await assert.rejects(
    state.service.updateAdvertisementStatus(
      String(advertisement._id),
      PropertyAdvertisementStatus.PUBLISHED,
      { id: String(property.agentId), role: 'agent' },
    ),
    BadRequestException,
  );
});

test('publishing requires an available, visible, unarchived property owned by the ad agent', async () => {
  const cases: Array<{
    label: string;
    property: Record<string, unknown> | null;
  }> = [
    { label: 'archived', property: { agentArchived: true, inventoryStatus: 'available' } },
    { label: 'admin-hidden', property: { adminHidden: true, inventoryStatus: 'available' } },
    { label: 'admin-removed', property: { adminRemoved: true, inventoryStatus: 'available' } },
    { label: 'sold', property: { inventoryStatus: 'sold' } },
    { label: 'rented', property: { inventoryStatus: 'rented' } },
    { label: 'missing', property: null },
    {
      label: 'different owner',
      property: {
        inventoryStatus: 'available',
        agentId: new Types.ObjectId(),
      },
    },
  ];

  for (const testCase of cases) {
    const state = makeService();
    const ad = {
      _id: new Types.ObjectId(),
      propertyId: state.propertyId,
      agentId: state.agentId,
      status: PropertyAdvertisementStatus.PAUSED,
      approvedAt: new Date(),
      async save() {},
    };
    state.advertisementsModel.findById = () => query(ad);
    const validProperty = {
      _id: state.propertyId,
      agentId: state.agentId,
      inventoryStatus: 'available',
      ...testCase.property,
    };
    let selectedFields = '';
    state.propertyModel.findById = () => {
      const result = query(testCase.property === null ? null : validProperty);
      result.select = (fields: string) => {
        selectedFields = fields;
        return result;
      };
      return result;
    };

    await assert.rejects(
      state.service.updateAdvertisementStatus(
        String(ad._id),
        PropertyAdvertisementStatus.PUBLISHED,
        { id: String(state.agentId), role: 'agent' },
      ),
      BadRequestException,
      testCase.label,
    );
    assert.equal(
      selectedFields,
      '_id agentId inventoryStatus agentArchived adminHidden adminRemoved',
    );
  }
});

test('advertisement save failure never marks the property published', async () => {
  const state = makeService();
  const advertisement = {
    _id: new Types.ObjectId(),
    propertyId: state.propertyId,
    agentId: state.agentId,
    status: PropertyAdvertisementStatus.PAUSED,
    approvedAt: new Date(),
    async save() {
      throw new Error('advertisement save failed');
    },
  };
  state.advertisementsModel.findById = () => query(advertisement);
  let propertyWrites = 0;
  state.propertyModel.updateOne = () => {
    propertyWrites += 1;
    return query({ matchedCount: 1, modifiedCount: 1 });
  };

  await assert.rejects(
    state.service.updateAdvertisementStatus(
      String(advertisement._id),
      PropertyAdvertisementStatus.PUBLISHED,
      { id: String(state.agentId), role: 'agent' },
    ),
    /advertisement save failed/,
  );
  assert.equal(propertyWrites, 0);
});

test('property eligibility write failure restores the prior advertisement state', async () => {
  const state = makeService();
  const previousPublishedAt = new Date(Date.now() - 60_000);
  const advertisement = {
    _id: new Types.ObjectId(),
    propertyId: state.propertyId,
    agentId: state.agentId,
    status: PropertyAdvertisementStatus.PAUSED,
    approvedAt: new Date(),
    pausedAt: previousPublishedAt,
    publishedAt: previousPublishedAt,
    async save() {},
  };
  const persistedStatuses: string[] = [];
  advertisement.save = async function save() {
    persistedStatuses.push(this.status);
  };
  state.advertisementsModel.findById = () => query(advertisement);
  state.propertyModel.updateOne = () => query({ matchedCount: 0, modifiedCount: 0 });

  await assert.rejects(
    state.service.updateAdvertisementStatus(
      String(advertisement._id),
      PropertyAdvertisementStatus.PUBLISHED,
      { id: String(state.agentId), role: 'agent' },
    ),
    /no longer eligible/,
  );
  assert.deepEqual(persistedStatuses, [
    PropertyAdvertisementStatus.PUBLISHED,
    PropertyAdvertisementStatus.PAUSED,
  ]);
  assert.equal(advertisement.status, PropertyAdvertisementStatus.PAUSED);
  assert.equal(advertisement.pausedAt, previousPublishedAt);
  assert.equal(advertisement.publishedAt, previousPublishedAt);
});

test('an agent cannot publish another agent advertisement', async () => {
  const state = makeService();
  const ad = {
    _id: new Types.ObjectId(),
    propertyId: state.propertyId,
    agentId: new Types.ObjectId(),
    status: PropertyAdvertisementStatus.PAUSED,
    approvedAt: new Date(),
  };
  state.advertisementsModel.findById = () => query(ad);

  await assert.rejects(
    state.service.updateAdvertisementStatus(
      String(ad._id),
      PropertyAdvertisementStatus.PUBLISHED,
      { id: String(state.agentId), role: 'agent' },
    ),
    /Advertisement not found/,
  );
});

test('a valid approved advertisement can be published and updates its canonical property', async () => {
  const state = makeService();
  const advertisement = {
    _id: new Types.ObjectId(),
    propertyId: state.propertyId,
    agentId: state.agentId,
    status: PropertyAdvertisementStatus.PAUSED,
    approvedAt: new Date(),
    async save() {},
  };
  state.advertisementsModel.findById = () => query(advertisement);
  let propertyStatus: unknown;
  state.propertyModel.updateOne = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    propertyStatus = (update.$set as Record<string, unknown>).status;
    return query({ matchedCount: 1, modifiedCount: 1 });
  };

  await state.service.updateAdvertisementStatus(
    String(advertisement._id),
    PropertyAdvertisementStatus.PUBLISHED,
    { id: String(state.agentId), role: 'agent' },
  );

  assert.equal(advertisement.status, PropertyAdvertisementStatus.PUBLISHED);
  assert.equal(propertyStatus, PropertyStatus.PUBLISHED);
});

test('an inventory-ended advertisement keeps approval for explicit resume only', async () => {
  const state = makeService();
  const approvedAt = new Date('2026-10-30T09:00:00.000Z');
  const advertisement = {
    _id: new Types.ObjectId(),
    propertyId: state.propertyId,
    agentId: state.agentId,
    status: PropertyAdvertisementStatus.ENDED,
    approvedAt,
    endedAt: new Date('2026-10-30T10:00:00.000Z'),
    async save() {},
  };
  state.advertisementsModel.findById = () => query(advertisement);
  let propertyStatus: unknown;
  state.propertyModel.updateOne = (
    _filter: unknown,
    update: Record<string, unknown>,
  ) => {
    propertyStatus = (update.$set as Record<string, unknown>).status;
    return query({ matchedCount: 1, modifiedCount: 1 });
  };

  await state.service.updateAdvertisementStatus(
    String(advertisement._id),
    PropertyAdvertisementStatus.PUBLISHED,
    { id: String(state.agentId), role: 'agent' },
  );

  assert.equal(advertisement.status, PropertyAdvertisementStatus.PUBLISHED);
  assert.equal(advertisement.approvedAt, approvedAt);
  assert.equal(propertyStatus, PropertyStatus.PUBLISHED);
});

test('analytics activity labels distinguish clicks from calls, chats, and property views', async () => {
  const state = makeService();
  const occurredAt = new Date('2026-10-30T09:00:00.000Z');
  state.propertyModel.find = () => query([]);
  state.advertisementsModel.find = () => query([{
    _id: new Types.ObjectId(),
    propertyId: null,
    status: PropertyAdvertisementStatus.PUBLISHED,
    submittedAt: occurredAt,
  }]);
  state.eventsModel.find = () => query([
    {
      _id: new Types.ObjectId(),
      type: PropertyAnalyticsEventType.CALL_CLICK,
      occurredAt,
      propertyId: { title: 'Call listing' },
    },
    {
      _id: new Types.ObjectId(),
      type: PropertyAnalyticsEventType.WHATSAPP_CLICK,
      occurredAt,
      propertyId: { title: 'WhatsApp listing' },
    },
    {
      _id: new Types.ObjectId(),
      type: PropertyAnalyticsEventType.PROPERTY_VIEW,
      occurredAt,
      propertyId: null,
    },
    {
      _id: new Types.ObjectId(),
      type: PropertyAnalyticsEventType.PROPERTY_VIEW,
      occurredAt,
      propertyId: { title: 'Viewed listing' },
    },
  ]);

  const activity = await state.service.getAgentRecentActivity(String(state.agentId));
  assert.deepEqual(
    activity.map((item) => item.title),
    [
      'Advertisement submitted',
      'Call button clicked',
      'WhatsApp button clicked',
      'Property viewed',
      'Property viewed',
    ],
  );
  assert.equal(activity[0].description, 'Property listing · published');
  assert.equal(activity[3].description, 'Property listing');
  assert.equal(activity[4].description, 'Viewed listing');
});

test('availability transitions end ads when inventory becomes unavailable and do not republish on return', async () => {
  const transitions = [
    { from: 'available', to: 'sold', expectedProperty: PropertyStatus.SOLD },
    { from: 'available', to: 'rented', expectedProperty: PropertyStatus.RENTED },
    { from: 'available', to: 'reserved', expectedProperty: PropertyStatus.RESERVED },
    { from: 'reserved', to: 'available', expectedProperty: PropertyStatus.AVAILABLE },
    { from: 'sold', to: 'available', expectedProperty: PropertyStatus.AVAILABLE },
    { from: 'rented', to: 'available', expectedProperty: PropertyStatus.AVAILABLE },
  ] as const;

  for (const transition of transitions) {
    const state = makeService();
    Object.assign(state.property, {
      status: transition.from === 'available'
        ? PropertyStatus.PUBLISHED
        : transition.from,
      inventoryStatus: transition.from,
    });
    const ad = {
      _id: new Types.ObjectId(),
      propertyId: state.propertyId,
      agentId: state.agentId,
      status: transition.from === 'available'
        ? PropertyAdvertisementStatus.PUBLISHED
        : PropertyAdvertisementStatus.ENDED,
      approvedAt: new Date(),
    };
    let propertyUpdate: Record<string, unknown> | undefined;
    state.propertyModel.updateOne = (
      _filter: unknown,
      update: Record<string, unknown>,
    ) => {
      propertyUpdate = update.$set as Record<string, unknown>;
      return query({ modifiedCount: 1 });
    };
    let advertisementUpdate: Record<string, unknown> | undefined;
    state.advertisementsModel.findOne = () => query(ad);
    state.advertisementsModel.updateOne = (
      _filter: unknown,
      update: Record<string, unknown>,
    ) => {
      advertisementUpdate = update.$set as Record<string, unknown>;
      return query({ modifiedCount: 1 });
    };

    await state.service.updateInventoryStatus(
      String(state.propertyId),
      transition.to,
      { id: String(state.agentId), role: 'agent' },
    );

    assert.equal(
      propertyUpdate?.status,
      transition.expectedProperty,
      transition.from + ' to ' + transition.to,
    );
    if (transition.to !== 'available') {
      assert.equal(advertisementUpdate?.status, PropertyAdvertisementStatus.ENDED);
    } else {
      assert.notEqual(propertyUpdate?.status, PropertyStatus.PUBLISHED);
      assert.equal(advertisementUpdate, undefined);
    }
  }
});

test('archive and restore require explicit confirmation', async () => {
  const state = makeService();
  await assert.rejects(
    state.service.archive(
      String(state.propertyId),
      { id: String(state.agentId), role: 'agent' },
      '',
    ),
    /Explicit archive confirmation/,
  );
  await assert.rejects(
    state.service.restore(
      String(state.propertyId),
      { id: String(state.agentId), role: 'agent' },
      '',
    ),
    /Explicit restore confirmation/,
  );
});

function availabilityFixture(publishedAt: Date, explicitDates = true) {
  const state = makeService();
  Object.assign(state.property, { status: PropertyStatus.PUBLISHED });
  const ad = {
    _id: new Types.ObjectId(),
    agentId: state.agentId,
    propertyId: state.propertyId,
    status: PropertyAdvertisementStatus.PUBLISHED,
    approvedAt: publishedAt,
    publishedAt,
    ...(explicitDates ? publicationDates(publishedAt) : {}),
  };
  const events = new Map<string, Record<string, unknown>>();
  const notices = new Set<string>();
  Object.assign(state.advertisementsModel, {
    findOne: (filter: { propertyId: unknown }) => {
      assert.ok(filter.propertyId instanceof Types.ObjectId);
      assert.ok(filter.propertyId.equals(state.propertyId));
      return query(ad);
    },
  });
  Object.assign(state.service, {
    availabilityEventModel: {
      find: (filter: { propertyId: unknown }) => {
        assert.ok(filter.propertyId instanceof Types.ObjectId);
        assert.ok(filter.propertyId.equals(state.propertyId));
        return query([]);
      },
      updateOne: ({ dedupeKey }, { $setOnInsert }) => {
        if (!events.has(dedupeKey)) events.set(dedupeKey, $setOnInsert);
        return query({});
      },
    },
    accountNotifications: {
      notifyUser: async (_userId, notification) => { notices.add(notification.dedupeKey); },
    },
  });
  const owner = { id: String(state.agentId), role: 'agent' };
  return { ...state, ad, events, notices, owner, id: String(state.propertyId) };
}

test('immediate publication creates a 14-day advertisement and records the publishing agent', async () => {
  const state = availabilityFixture(new Date());
  const property = state.property;
  class NewProperty {
    async save() { return property; }
  }
  Object.assign(state.service, { propertyModel: NewProperty });
  let publication;
  state.advertisementsModel.create = async (values) => {
    publication = { ...values, _id: state.ad._id };
    return publication;
  };

  await state.service.create({} as never, state.owner.id);

  assert.equal(publication.expiresAt.getTime() - publication.publishedAt.getTime(), LISTING_VALIDITY_MS);
  assert.equal(String(state.events.get('published')?.actorId), state.owner.id);
});

test('confirmation preserves legacy expiry and a repeated request records one event', async () => {
  const original = new Date(Date.now() - 2 * 86_400_000);
  const state = availabilityFixture(original, false);
  state.advertisementsModel.findOneAndUpdate = (_filter, update) =>
    query(Object.assign(state.ad, update.$set));
  const first = await state.service.confirmAvailability(state.id, state.owner);
  const retry = await state.service.confirmAvailability(state.id, state.owner);

  assert.equal(first.duplicate, false);
  assert.equal(retry.duplicate, true);
  assert.equal(retry.availability?.expiresAt.getTime(), original.getTime() + LISTING_VALIDITY_MS);
  assert.equal(String(retry.availability?.lastAvailabilityConfirmedBy), state.owner.id);
  assert.equal(state.events.size, 1);
});

test('expired ads are excluded from public details and remain visible in owner management and admin history', async () => {
  const state = availabilityFixture(new Date(Date.now() - LISTING_VALIDITY_MS - 60_000), false);
  Object.assign(state.property, { toObject: () => ({ ...state.property }) });
  state.advertisementsModel.find = () => query([state.ad]);

  await assert.rejects(state.service.findById(state.id), /not found/);
  const [managed] = await state.service.findByAgent(state.owner.id);
  assert.equal((managed as unknown as { availability: { expired: boolean } }).availability.expired, true);
  assert.equal((await state.service.getAvailabilityHistory(state.id, { id: String(new Types.ObjectId()), role: 'admin' })).availability?.expired, true);
});

test('only the owner can renew an eligible expired advertisement and requests cannot renew it twice', async () => {
  const state = availabilityFixture(new Date(Date.now() - LISTING_VALIDITY_MS - 60_000), false);
  const expiry = state.ad.publishedAt.getTime() + LISTING_VALIDITY_MS;
  const stranger = { id: String(new Types.ObjectId()), role: 'agent' };
  await assert.rejects(state.service.renewListing(state.id, stranger), /not found/);
  await assert.rejects(state.service.renewListing(state.id, { ...stranger, role: 'admin' }), /listing owner/);
  Object.assign(state.property, { adminFlagged: true });
  await assert.rejects(state.service.renewListing(state.id, state.owner), /approved, available/);
  Object.assign(state.property, { adminFlagged: false });
  state.ad.status = PropertyAdvertisementStatus.REJECTED;
  await assert.rejects(state.service.renewListing(state.id, state.owner), /approved advertisement/);
  state.ad.status = PropertyAdvertisementStatus.PUBLISHED;
  state.advertisementsModel.findOneAndUpdate = (_filter, update) => {
    if (state.ad.expiresAt && state.ad.expiresAt > new Date()) return query(null);
    return query(Object.assign(state.ad, update.$set));
  };

  const attempts = await Promise.allSettled([
    state.service.renewListing(state.id, state.owner),
    state.service.renewListing(state.id, state.owner),
  ]);

  assert.equal(attempts.filter((attempt) => attempt.status === 'fulfilled').length, 1);
  assert.equal(state.ad.expiresAt?.getTime(), state.ad.publishedAt.getTime() + LISTING_VALIDITY_MS);
  const renewal = [...state.events.values()].find((event) => event.type === 'renewed');
  assert.equal((renewal?.previousExpiry as Date).getTime(), expiry);
  assert.equal(String(renewal?.actorId), state.owner.id);
  assert.equal(state.notices.size, 2);
});

test('expiry resumes after interruption and repeated processing keeps one event and notification', async () => {
  const now = new Date();
  const state = availabilityFixture(new Date(now.getTime() - LISTING_VALIDITY_MS - 60_000), false);
  const ad = state.ad as typeof state.ad & { expiredAt?: Date; expiryProcessedAt?: Date };
  state.advertisementsModel.find = (filter) => query(
    '$or' in (filter as object) && !ad.expiryProcessedAt ? [ad] : [],
  );
  state.advertisementsModel.findOneAndUpdate = (_filter, update) => query(Object.assign(ad, update.$set));
  let interrupted = false;
  state.advertisementsModel.updateOne = (_filter, update) => {
    if (!interrupted) {
      interrupted = true;
      throw new Error('Process interrupted before reconciliation marker');
    }
    Object.assign(ad, update.$set);
    return query({});
  };
  Object.assign(state.property, { adminHidden: true });

  await assert.rejects(state.service.processAvailabilityDeadlines(now), /interrupted/);
  assert.equal((await state.service.processAvailabilityDeadlines(now)).expired, 1);
  assert.equal((await state.service.processAvailabilityDeadlines(now)).expired, 0);
  assert.equal(ad.status, PropertyAdvertisementStatus.ENDED);
  assert.equal(ad.expiredAt?.getTime(), ad.publishedAt.getTime() + LISTING_VALIDITY_MS);
  assert.equal(state.events.size, 1);
  assert.equal(state.notices.size, 1);
  assert.equal(state.property.status, PropertyStatus.PUBLISHED);
  assert.equal(state.property.adminHidden, true);
});

test('My Ads exposes eligible actions, publication dates and promotion status without private activation fields', async () => {
  const state = makeService();
  const publishedAt = new Date(Date.now() - 60_000);
  const expiresAt = new Date(Date.now() + 60_000);
  const promotion = {
    package: 'elite', status: 'active', publishedAt, activatedAt: publishedAt, expiresAt, transactionId: new Types.ObjectId(),
  };
  const ad = { _id: new Types.ObjectId(), propertyId: state.property, agentId: state.agentId,
    status: PropertyAdvertisementStatus.PAUSED, approvedAt: publishedAt, publishedAt, expiresAt, creditPromotion: promotion };
  Object.assign(state.advertisementsModel, { find: () => query([ad]) });
  const [paused] = await state.service.findAdvertisementsByAgent(String(state.agentId));
  assert.equal(paused.canResume, true);
  assert.equal(paused.availability?.publishedAt, publishedAt);
  assert.equal(paused.availability?.expiresAt, expiresAt);
  assert.deepEqual(paused.promotion, { package: 'elite', status: 'suspended' });
  assert.equal(Object.prototype.hasOwnProperty.call(paused, 'creditPromotion'), false);

  const expiredAt = new Date(Date.now() - 1_000);
  const expiredAd = { ...ad, status: PropertyAdvertisementStatus.ENDED, expiresAt: expiredAt, expiredAt };
  Object.assign(state.advertisementsModel, { find: () => query([expiredAd]) });
  const [processing] = await state.service.findAdvertisementsByAgent(String(state.agentId));
  assert.equal(processing.canResume, false);
  assert.equal(processing.availability?.actionUnavailableReason, 'Expiry is being processed. Try renewing again shortly.');

  Object.assign(state.advertisementsModel, { find: () => query([{ ...expiredAd, expiryProcessedAt: new Date() }]) });
  const [renewable] = await state.service.findAdvertisementsByAgent(String(state.agentId));
  assert.equal(renewable.availability?.pendingAction, 'renew');
  assert.equal(renewable.availability?.actionUnavailableReason, null);

  state.property.adminHidden = true;
  const [hidden] = await state.service.findAdvertisementsByAgent(String(state.agentId));
  assert.equal(hidden.availability?.actionUnavailableReason, 'Only approved, available inventory can be renewed.');
}
);
