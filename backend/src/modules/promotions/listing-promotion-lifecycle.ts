import { Types } from 'mongoose';
import { LISTING_VALIDITY_MS } from '../properties/property-availability';
import { PropertyAdvertisementStatus, type PropertyAdvertisement } from '../properties/schemas/property-advertisement.schema';
import { listingPackages, listingPackageKeys, type ListingPackage } from './listing-credit.constants';

const day = 24 * 60 * 60 * 1000;
export const promotionPolicyPending = 'Promotion changes and automatic credit returns are disabled until an approved credit policy is available.';

function validDate(value: unknown): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

type Publication = Pick<PropertyAdvertisement, 'publishedAt' | 'expiresAt'>;

function publicationExpiry(publication: Publication) {
  if (!validDate(publication.publishedAt)) return null;
  if (publication.expiresAt === undefined) {
    return new Date(publication.publishedAt.getTime() + LISTING_VALIDITY_MS);
  }
  return validDate(publication.expiresAt) ? publication.expiresAt : null;
}

export function newPromotionExpiry(publication: Publication, packageName: ListingPackage, startedAt: Date) {
  const listingExpiry = publicationExpiry(publication);
  if (!listingExpiry || publication.publishedAt > startedAt || listingExpiry <= startedAt) return null;
  const standardExpiry = startedAt.getTime() + listingPackages[packageName].durationDays * day;
  return new Date(Math.min(listingExpiry.getTime(), standardExpiry));
}

export function listingPromotionState(
  ad: Pick<PropertyAdvertisement, 'publishedAt' | 'expiresAt' | 'expiredAt' | 'status' | 'creditPromotion'>,
  enabledPackages: readonly ListingPackage[],
  now = new Date(),
) {
  const promotion = ad.creditPromotion;
  if (!promotion || !listingPackageKeys.includes(promotion.package)) return null;

  const listingExpiry = publicationExpiry(ad);
  const startsAt = validDate(promotion.activatedAt) ? promotion.activatedAt : null;
  const storedExpiry = validDate(promotion.expiresAt) ? promotion.expiresAt : null;
  const samePublication = validDate(ad.publishedAt) && validDate(promotion.publishedAt) &&
    ad.publishedAt.getTime() === promotion.publishedAt.getTime();
  const expiresAt = listingExpiry && storedExpiry && samePublication
    ? new Date(Math.min(listingExpiry.getTime(), storedExpiry.getTime()))
    : storedExpiry;
  const revoked = promotion.status === 'revoked' || promotion.revokedAt != null;
  const validTerm = samePublication && startsAt && expiresAt && storedExpiry && listingExpiry &&
    startsAt >= ad.publishedAt && startsAt <= now && startsAt < expiresAt &&
    promotion.transactionId instanceof Types.ObjectId && (promotion.status === undefined || promotion.status === 'active');
  const inTerm = Boolean(validTerm && expiresAt > now && !ad.expiredAt);
  const status = revoked ? 'revoked' : !validTerm ? 'inactive' : !inTerm ? 'expired' :
    ad.status !== PropertyAdvertisementStatus.PUBLISHED || !enabledPackages.includes(promotion.package) ? 'suspended' : 'active';
  const remainingMs = inTerm && !revoked ? expiresAt.getTime() - now.getTime() : 0;
  const consumptionEnd = validDate(promotion.revokedAt) ? Math.min(now.getTime(), promotion.revokedAt.getTime()) : now.getTime();
  const consumedMs = startsAt && expiresAt
    ? Math.max(0, Math.min(consumptionEnd, expiresAt.getTime()) - startsAt.getTime()) : 0;
  return {
    package: promotion.package,
    status,
    startsAt,
    expiresAt,
    remainingMs,
    consumedMs,
    canRevoke: inTerm && !revoked,
    changesEnabled: false as const,
    creditAdjustment: null,
    eligibleCreditReturn: null,
  };
}
