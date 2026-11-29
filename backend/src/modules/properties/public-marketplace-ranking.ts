import type { PipelineStage } from 'mongoose';
import type { ListingPackage } from '../promotions/listing-credit.constants';
import type { QueryPropertyDto } from './dto/query-property.dto';
import { activeAdvertisementTimeFilter } from './property-availability';
import { PropertyAdvertisementStatus } from './schemas/property-advertisement.schema';

const packageByPriority = [null, 'featured', 'prime', 'elite'] as const satisfies readonly (ListingPackage | null)[];

export function marketplaceSecondarySort(sortBy: QueryPropertyDto['sortBy']): Record<string, 1 | -1> {
  if (sortBy === 'price_asc') return { price: 1, createdAt: -1, _id: -1 };
  if (sortBy === 'price_desc') return { price: -1, createdAt: -1, _id: -1 };
  return { createdAt: -1, _id: -1 };
}

export function rankedMarketplacePipeline(options: {
  filter: Record<string, unknown>;
  advertisementCollection: string;
  propertyCollection: string;
  enabledPackages: readonly ListingPackage[];
  now: Date;
  sort: Record<string, 1 | -1>;
  skip: number;
  limit: number;
}): PipelineStage[] {
  const { filter, advertisementCollection, propertyCollection, enabledPackages, now, sort, skip, limit } = options;
  const branches = packageByPriority.flatMap((name, priority) => name && enabledPackages.includes(name)
    ? [{ case: { $eq: ['$_advertisement.creditPromotion.package', name] }, then: priority }]
    : []);
  const promotion = '$_advertisement.creditPromotion';
  const activePromotion = {
    $and: [
      { $ne: [{ $ifNull: ['$adminFlagged', false] }, true] },
      { $eq: [{ $type: '$_advertisement.approvedAt' }, 'date'] },
      { $eq: [{ $type: promotion + '.transactionId' }, 'objectId'] },
      { $eq: [promotion + '.publishedAt', '$_advertisement.publishedAt'] },
      { $eq: [{ $type: promotion + '.activatedAt' }, 'date'] },
      { $gte: [promotion + '.activatedAt', '$_advertisement.publishedAt'] },
      { $lte: [promotion + '.activatedAt', now] },
      { $eq: [{ $type: promotion + '.expiresAt' }, 'date'] },
      { $gt: [promotion + '.expiresAt', now] },
      { $eq: [{ $ifNull: [promotion + '.revokedAt', null] }, null] },
      { $or: [
        { $eq: [{ $type: promotion + '.status' }, 'missing'] },
        { $eq: [promotion + '.status', 'active'] },
      ] },
    ],
  };

  return [
    { $match: filter },
    { $lookup: {
      from: advertisementCollection,
      localField: '_id',
      foreignField: 'propertyId',
      let: { owner: '$agentId' },
      pipeline: [
        { $match: {
          status: PropertyAdvertisementStatus.PUBLISHED,
          agentId: { $type: 'objectId' },
          expiredAt: null,
          ...activeAdvertisementTimeFilter(now),
          $expr: { $eq: ['$agentId', '$$owner'] },
        } },
        { $sort: { _id: 1 } },
        { $limit: 1 },
        { $project: { _id: 0, publishedAt: 1, approvedAt: 1, creditPromotion: 1 } },
      ],
      as: '_advertisement',
    } },
    { $unwind: '$_advertisement' },
    { $project: {
      _id: 1,
      price: 1,
      createdAt: 1,
      // Zero is a computed value here. A numeric projection would include a stored field.
      promotionPriority: branches.length
        ? { $cond: [activePromotion, { $switch: { branches, default: 0 } }, 0] }
        : { $literal: 0 },
    } },
    { $sort: { promotionPriority: -1, ...sort } },
    { $facet: {
      data: [
        ...(skip ? [{ $skip: skip }] : []),
        { $limit: limit },
        { $lookup: {
          from: propertyCollection,
          localField: '_id',
          foreignField: '_id',
          pipeline: [{ $project: {
            title: 1, description: 1, purpose: 1, propertyType: 1, price: 1,
            areaSize: 1, areaUnit: 1, 'location.city': 1, 'location.area': 1,
            features: 1, images: 1, agentId: 1, status: 1, inventoryStatus: 1,
            isFeatured: 1, viewsCount: 1, createdAt: 1, updatedAt: 1,
          } }],
          as: '_property',
        } },
        { $unwind: '$_property' },
        { $replaceWith: { $mergeObjects: ['$_property', {
          activePromotionPackage: { $arrayElemAt: [packageByPriority, '$promotionPriority'] },
        }] } },
      ],
      counts: [{ $count: 'total' }],
    } },
  ];
}
