import { Types } from 'mongoose';
import { PropertyAdvertisementStatus } from './schemas/property-advertisement.schema';

export const AVAILABILITY_CONFIRMATION_MS = 24 * 60 * 60 * 1000;
export const LISTING_VALIDITY_MS = 14 * AVAILABILITY_CONFIRMATION_MS;

export function publicationDates(now: Date) {
  return {
    publishedAt: now,
    expiresAt: new Date(now.getTime() + LISTING_VALIDITY_MS),
    nextAvailabilityConfirmationAt: new Date(now.getTime() + AVAILABILITY_CONFIRMATION_MS),
  };
}

export function firstPublicationFields(now: Date, actorId: string, actorRole: 'agent' | 'admin') {
  return {
    ...publicationDates(now),
    initialPublishedAt: now,
    initialPublishedBy: new Types.ObjectId(actorId),
    initialPublisherRole: actorRole,
    publicationEventPending: true,
  };
}

export function activeAdvertisementTimeFilter(now = new Date()) {
  return {
    $or: [
      { expiresAt: { $gt: now }, publishedAt: { $lte: now, $type: 'date' } },
      {
        expiresAt: { $exists: false },
        publishedAt: {
          $gt: new Date(now.getTime() - LISTING_VALIDITY_MS),
          $lte: now,
        },
      },
    ],
  };
}

export function expiredAdvertisementTimeFilter(now: Date) {
  return {
    $or: [
      { expiresAt: { $lte: now, $type: 'date' } },
      {
        expiresAt: { $exists: false },
        publishedAt: { $lte: new Date(now.getTime() - LISTING_VALIDITY_MS), $type: 'date' },
      },
    ],
  };
}

export function isPublishedOrExpired(status: PropertyAdvertisementStatus, expiredAt?: Date) {
  return status === PropertyAdvertisementStatus.PUBLISHED ||
    (status === PropertyAdvertisementStatus.ENDED && Boolean(expiredAt));
}
