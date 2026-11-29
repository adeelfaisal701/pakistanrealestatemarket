import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Types, type PipelineStage } from 'mongoose';
import { AreaUnit, PropertyPurpose, PropertyType } from '../src/modules/properties/schemas/property.schema';
import { PropertiesService } from '../src/modules/properties/properties.service';
import { marketplaceSecondarySort, rankedMarketplacePipeline } from '../src/modules/properties/public-marketplace-ranking';

type Row = Record<string, unknown>;
const day = 86_400_000;
const now = new Date();
const identifier = (value: number) => new Types.ObjectId(value.toString(16).padStart(24, '0'));
const agentId = identifier(100);
const publishedAt = new Date(now.getTime() - day);
const activeUntil = new Date(now.getTime() + day);
const expiredAt = new Date(now.getTime() - 1000);
const at = (row: unknown, path: string) => path.split('.').reduce<unknown>(
  (value, key) => value && typeof value === 'object' ? (value as Row)[key] : undefined, row,
);
const comparable = (value: unknown) =>
  value instanceof Date ? value.getTime() : value instanceof Types.ObjectId ? value.toHexString() : value;
const equal = (left: unknown, right: unknown) => comparable(left) === comparable(right);
const compare = (left: unknown, right: unknown) => {
  const a = comparable(left);
  const b = comparable(right);
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
};
const type = (value: unknown) => value === undefined ? 'missing' : value instanceof Date ? 'date' :
  value instanceof Types.ObjectId ? 'objectId' : value === null ? 'null' : typeof value;

// These fixtures evaluate the generated expressions and filters. They do not
// substitute for a dedicated MongoDB execution-plan and performance check.
function evaluate(expression: unknown, row: Row, scope: Row = {}): unknown {
  if (typeof expression === 'string' && expression.startsWith('$$')) return at(scope, expression.slice(2));
  if (typeof expression === 'string' && expression.startsWith('$')) return at(row, expression.slice(1));
  if (!expression || typeof expression !== 'object' || expression instanceof Date) return expression;
  const [[operator, argument]] = Object.entries(expression);
  const output = (value: unknown) => evaluate(value, row, scope);
  if (operator === '$literal') return argument;
  if (operator === '$type') return type(output(argument));
  if (operator === '$switch') {
    const branch = argument.branches.find((item) => output(item.case));
    return output(branch?.then ?? argument.default);
  }
  if (operator === '$and') return argument.every(output);
  if (operator === '$or') return argument.some(output);
  const [left, right, fallback] = argument;
  switch (operator) {
    case '$cond': return output(left) ? output(right) : output(fallback);
    case '$ifNull': return output(left) ?? output(right);
    case '$eq': return equal(output(left), output(right));
    case '$ne': return !equal(output(left), output(right));
    case '$gt': return compare(output(left), output(right)) > 0;
    case '$gte': return compare(output(left), output(right)) >= 0;
    case '$lte': return compare(output(left), output(right)) <= 0;
    default: throw new Error('Unexpected expression ' + operator);
  }
}

function matches(row: Row, filter: Row, scope: Row = {}): boolean {
  return Object.entries(filter).every(([key, requested]) => {
    if (key === '$or') return (requested as Row[]).some((clause) => matches(row, clause, scope));
    if (key === '$expr') return Boolean(evaluate(requested, row, scope));
    const current = at(row, key);
    if (requested instanceof RegExp) return typeof current === 'string' && requested.test(current);
    if (requested === null) return current == null;
    if (!requested || typeof requested !== 'object' || requested instanceof Types.ObjectId) return equal(current, requested);
    return Object.entries(requested).every(([operator, value]) => {
      switch (operator) {
        case '$ne': return !equal(current, value);
        case '$in': return (value as unknown[]).some((item) => item === null ? current == null : equal(current, item));
        case '$type': return type(current) === value;
        case '$exists': return (current !== undefined) === value;
        case '$gt': return current != null && compare(current, value) > 0;
        case '$gte': return current != null && compare(current, value) >= 0;
        case '$lte': return current != null && compare(current, value) <= 0;
        default: throw new Error('Unexpected match operator ' + operator);
      }
    });
  });
}

function fixture() {
  const properties: Row[] = [];
  const advertisements: Row[] = [];
  let settings: Row[] = ['elite', 'prime', 'featured'].map((name) => ({ package: name, active: true, cost: 1 }));
  const add = (title: string, overrides: Row = {}, promotion?: Row, adOverrides: Row = {}) => {
    const _id = identifier(properties.length + 1);
    properties.push({
      _id, title, agentId, status: 'published', inventoryStatus: 'available',
      location: { city: 'Lahore', area: 'Gulberg' },
      propertyType: 'Plot', purpose: 'Sale', price: 100, areaUnit: 'Marla', areaSize: 10,
      createdAt: publishedAt, images: ['https://example.test/listing.jpg'],
      privateLocation: { address: 'Private' }, promotionPriority: 100, ...overrides,
    });
    advertisements.push({
      _id, propertyId: _id, agentId, status: 'published', publishedAt, approvedAt: publishedAt,
      expiresAt: activeUntil, ...adOverrides,
      ...(promotion ? { creditPromotion: {
        transactionId: identifier(999), publishedAt, activatedAt: publishedAt, expiresAt: activeUntil, ...promotion,
      } } : {}),
    });
    return _id;
  };
  const propertyModel = {
    collection: { name: 'properties' },
    hydrate: (row: unknown) => row,
    aggregate: (pipeline: PipelineStage[]) => ({
      allowDiskUse: (enabled: boolean) => {
        assert.equal(enabled, true);
        return { exec: async () => {
          assert.deepEqual(pipeline.map((stage) => Object.keys(stage)[0]),
            ['$match', '$lookup', '$unwind', '$project', '$sort', '$facet']);
          const [match, lookup, , projection, sort, facet] = pipeline as [
            PipelineStage.Match, PipelineStage.Lookup, PipelineStage.Unwind, PipelineStage.Project, PipelineStage.Sort, PipelineStage.Facet,
          ];
          const advertisementMatch = (lookup.$lookup.pipeline[0] as PipelineStage.Match).$match;
          const ranked = properties.filter((property) => matches(property, match.$match)).flatMap((property) => {
            const advertisement = advertisements.find((candidate) =>
              equal(candidate[lookup.$lookup.foreignField], property[lookup.$lookup.localField]) &&
              matches(candidate, advertisementMatch, { owner: property.agentId }));
            return advertisement ? [{
              ...property, promotionPriority: evaluate(projection.$project.promotionPriority, { ...property, _advertisement: advertisement }),
            }] : [];
          });
          ranked.sort((left, right) => {
            for (const [key, direction] of Object.entries(sort.$sort)) {
              const difference = compare(at(left, key), at(right, key));
              if (difference) return difference * Number(direction);
            }
            return 0;
          });
          const slice = facet.$facet.data;
          const skip = (slice.find((stage) => '$skip' in stage) as PipelineStage.Skip)?.$skip ?? 0;
          const limit = (slice.find((stage) => '$limit' in stage) as PipelineStage.Limit).$limit;
          assert.deepEqual(facet.$facet.counts, [{ $count: 'total' }]);
          const replacement = slice.at(-1) as PipelineStage.ReplaceWith;
          const [packages, priority] = (replacement.$replaceWith as Row).$mergeObjects[1].activePromotionPackage.$arrayElemAt;
          assert.equal(priority, '$promotionPriority');
          const data = ranked.slice(skip, skip + limit).map((row) => ({
            ...row, activePromotionPackage: packages[row.promotionPriority],
          }));
          return [{ data, counts: ranked.length ? [{ total: ranked.length }] : [] }];
        } };
      },
    }),
    populate: async (rows: Row[], options: Row) => {
      assert.deepEqual(options, { path: 'agentId', select: 'name phone agencyName avatarUrl isVerified' });
      return rows;
    },
  };
  const query = {
    select: () => query, lean: () => query,
    exec: async () => settings.filter((setting) => setting.active),
  };
  const service = new PropertiesService(
    propertyModel as never, {} as never, {} as never,
    { findPublicAgentIdsForAgency: async () => [String(agentId)] } as never, {} as never, {} as never,
    { collection: { name: 'propertyadvertisements' } } as never,
    undefined, undefined, undefined, undefined, undefined, undefined,
    { find: (filter: unknown) => { assert.deepEqual(filter, { active: true }); return query; } } as never,
  );
  return { add, service, advertisements, setSettings: (value: Row[]) => { settings = value; } };
}

test('promotion priority applies before pagination and preserves deterministic secondary ordering and totals', async () => {
  const { add, service } = fixture();
  add('Normal late', { createdAt: activeUntil, isFeatured: true, price: 2 });
  add('Elite expensive', { price: 501 }, { package: 'elite' });
  add('Featured', { price: 1 }, { package: 'featured' });
  add('Prime expensive', { price: 200 }, { package: 'prime' });
  add('Elite cheap 1', { price: 120 }, { package: 'elite' });
  add('Elite cheap 2', { price: 120 }, { package: 'elite' });
  add('Prime cheap', { price: 1 }, { package: 'prime' });
  add('Normal early', { price: 1 });
  const pages = await Promise.all([1, 2, 3].map((page) => service.findAll({ sortBy: 'price_asc', page, limit: 3 })));
  assert.deepEqual(pages.map((result) => result.data.map((item) => item.title)), [
    ['Elite cheap 2', 'Elite cheap 1', 'Elite expensive'],
    ['Prime cheap', 'Prime expensive', 'Featured'],
    ['Normal early', 'Normal late'],
  ]);
  assert.deepEqual(pages.map((result) => result.meta), [1, 2, 3].map((page) => ({ total: 8, totalPages: 3, page, limit: 3 })));
  assert.equal(new Set(pages.flatMap((result) => result.data.map((item) => String(item._id)))).size, 8);
  assert.deepEqual(pages.map((result) => result.data.map((item) => item.activePromotionPackage)), [
    ['elite', 'elite', 'elite'], ['prime', 'prime', 'featured'], [null, null],
  ]);
  assert.equal(pages[0].data[0].promotionPriority, undefined);
  assert.equal(pages[0].data[0].privateLocation, undefined);
  const newest = await service.findAll({ sortBy: 'newest' });
  assert.deepEqual(newest.data.slice(-2).map((item) => item.title), ['Normal late', 'Normal early']);
  const descending = await service.findAll({ sortBy: 'price_desc' });
  assert.equal(descending.data[0].title, 'Elite expensive');
});

test('invalid promotions sort as Normal while ineligible listings never appear', async () => {
  const { add, advertisements, setSettings, service } = fixture();
  setSettings([{ package: 'elite', active: true, cost: 1 }, { package: 'prime', active: false, cost: 1 }]);
  add('Enabled', {}, { package: 'elite' });
  add('Disabled package', {}, { package: 'prime' });
  add('Expired promotion', {}, { package: 'elite', expiresAt: expiredAt });
  add('Revoked promotion', {}, { package: 'elite', revokedAt: new Date() });
  add('Inactive promotion', {}, { package: 'elite', status: 'inactive' });
  add('Old publication', {}, { package: 'elite', publishedAt: expiredAt });
  add('Future activation', {}, { package: 'elite', activatedAt: activeUntil });
  add('Invalid promotion reference', {}, { package: 'elite', transactionId: 'fake' });
  add('Legacy active', {}, { package: 'elite' }, { expiresAt: undefined });
  add('Expired ad', {}, { package: 'elite' }, { expiresAt: expiredAt });
  add('Expired ad marker', {}, { package: 'elite' }, { expiredAt });
  add('Hidden', { adminHidden: true }, { package: 'elite' });
  add('Removed', { adminRemoved: true }, { package: 'elite' });
  add('Archived', { agentArchived: true }, { package: 'elite' });
  add('Unavailable', { inventoryStatus: 'rented' }, { package: 'elite' });
  add('Unpublished', { status: 'pending_approval' }, { package: 'elite' });
  add('Wrong owner', {}, { package: 'elite' }, { agentId: identifier(400) });
  add('Paused ad', {}, { package: 'elite' }, { status: 'paused' });
  add('Flagged but still public', { adminFlagged: true }, { package: 'elite' });
  add('No ad', {}, { package: 'elite' });
  advertisements.pop();

  const result = await service.findAll({ sortBy: 'featured' });
  assert.deepEqual(result.data.map((item) => item.title), [
    'Legacy active', 'Enabled', 'Flagged but still public', 'Invalid promotion reference',
    'Future activation', 'Old publication', 'Inactive promotion',
    'Revoked promotion', 'Expired promotion', 'Disabled package',
  ]);
  assert.equal(result.meta.total, 10);
  assert.deepEqual(result.data.map((item) => item.activePromotionPackage), ['elite', 'elite', ...Array(8).fill(null)]);

  setSettings([]);
  const unconfigured = await service.findAll({});
  assert.equal(unconfigured.data[0].title, 'Flagged but still public');
  assert.equal(unconfigured.meta.total, 10);
  assert.ok(unconfigured.data.every((item) => item.activePromotionPackage === null));
});

test('existing location, keyword, category, price, area and feature filters stay upstream of ranking', async () => {
  const { add, service } = fixture();
  add('Lahore plot', {}, { package: 'prime' });
  add('Lahore plot organic');
  add('Karachi Elite', { location: { city: 'Karachi', area: 'Gulberg' } }, { package: 'elite' });
  add('Elsewhere in Lahore', { location: { city: 'Lahore', area: 'DHA' } }, { package: 'elite' });
  add('House elite', { propertyType: 'House', features: { bedrooms: 3, rooms: { tvLounges: 1 } } }, { package: 'elite' });
  add('House without lounge', { propertyType: 'House', features: { bedrooms: 3 } });
  add('Rent elite', { purpose: 'Rent' }, { package: 'elite' });
  add('Expensive elite', { price: 200 }, { package: 'elite' });
  add('Large elite', { areaSize: 20 }, { package: 'elite' });
  const filtered = await service.findAll({
    city: 'Lahore', area: 'Gulberg', propertyType: PropertyType.PLOT, purpose: PropertyPurpose.SALE, agencyName: 'Agency',
    minPrice: 100, maxPrice: 100, areaUnit: AreaUnit.MARLA, minArea: 10, maxArea: 10, limit: 1,
  });
  assert.deepEqual(filtered.data.map((item) => item.title), ['Lahore plot']);
  assert.deepEqual(filtered.meta, { total: 2, totalPages: 2, page: 1, limit: 1 });
  const houses = await service.findAll({
    propertyType: PropertyType.HOUSE, bedrooms: 3, feature: 'rooms:tvLounges', agentId: String(agentId),
  });
  assert.deepEqual(houses.data.map((item) => item.title), ['House elite']);
  const empty = await service.findAll({ city: 'Islamabad', page: 2, limit: 1 });
  assert.deepEqual(empty, { data: [], meta: { total: 0, totalPages: 0, page: 2, limit: 1 } });
});

test('ranking reads the current package and drops priority after promotion revocation', async () => {
  const { add, advertisements, service } = fixture();
  add('Changing tier', {}, { package: 'featured' });
  add('Prime', {}, { package: 'prime' });
  assert.deepEqual((await service.findAll({})).data.map((row) => row.title), ['Prime', 'Changing tier']);

  // Exercise ranking against controlled data while financial tier changes are disabled.
  const activation = advertisements[0].creditPromotion as Row;
  Object.assign(activation, { package: 'elite' });
  assert.deepEqual((await service.findAll({})).data.map((row) => row.title), ['Changing tier', 'Prime']);
  Object.assign(activation, { status: 'revoked', revokedAt: new Date() });
  assert.deepEqual((await service.findAll({})).data.map((row) => row.title), ['Prime', 'Changing tier']);
});

test('the sort keeps only compact rows before collecting the page and hides internal fields', () => {
  const pipeline = rankedMarketplacePipeline({
    filter: { status: 'published' }, advertisementCollection: 'propertyadvertisements',
    propertyCollection: 'properties', enabledPackages: ['elite'], now,
    sort: marketplaceSecondarySort('newest'), skip: 10, limit: 10,
  });
  const project = (pipeline[3] as PipelineStage.Project).$project;
  assert.deepEqual(Object.keys(project), ['_id', 'price', 'createdAt', 'promotionPriority']);
  const facet = (pipeline[5] as PipelineStage.Facet).$facet;
  assert.deepEqual(facet.data.slice(0, 2), [{ $skip: 10 }, { $limit: 10 }]);
  const projection = ((facet.data[2] as PipelineStage.Lookup).$lookup.pipeline[0] as PipelineStage.Project).$project;
  assert.equal(projection.privateLocation, undefined);
  assert.equal(projection.creditPromotion, undefined);
});
