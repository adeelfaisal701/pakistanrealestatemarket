import { AreaUnit, PropertyStatus } from '../../modules/properties/schemas/property.schema';
import { PropertyAdvertisementStatus as Ad } from '../../modules/properties/schemas/property-advertisement.schema';
import { PropertyAvailabilityEventType as Event } from '../../modules/properties/schemas/property-availability-event.schema';
import { AVAILABILITY_CONFIRMATION_MS, LISTING_VALIDITY_MS, firstPublicationFields, publicationDates } from '../../modules/properties/property-availability';
import { DemoMedia } from './demo-media';
import { demoId, DemoRow, Fields, row } from './demo-records';
import { listingCoverMediaKey, listings, propertyType, purposeFor } from './demo-seed-data';

export const hoursBefore = (now: Date, hours: number) => new Date(now.getTime() - hours * 3600000);
export const after = (date: Date, duration: number) => new Date(date.getTime() + duration);

export function notice(key: string, recipient: string, type: string, title: string, message: string,
  link: string, entityType: string, entityId: string, dedupeKey: string, occurredAt: Date, read = false) {
  const userId = demoId('accounts', recipient);
  return row('notifications', key, {
    userId, type, title, message, link, entityType, entityId, dedupeKey, occurredAt, readAt: read ? occurredAt : null,
    createdAt: occurredAt, updatedAt: occurredAt, pushPending: false,
  }, { userId, dedupeKey });
}

export function listingRows(media: Map<string, DemoMedia>, now: Date): DemoRow[] {
  const properties: DemoRow[] = [], advertisements: DemoRow[] = [], events: DemoRow[] = [], notifications: DemoRow[] = [];
  listings.forEach((listing, index) => {
    const { key, scenario, owner, area } = listing;
    const agentId = demoId('accounts', owner);
    const propertyId = demoId('properties', key);
    const advertisementId = demoId('advertisements', key);
    const ageHours: Partial<Record<typeof scenario, number>> = {
      new: 1, expiring: 320, expired: 360, confirmed: 48, due: 30, renewed: 3,
    };
    const published = hoursBefore(now, ageHours[scenario] ?? (index + 4));
    const initial = scenario === 'renewed' ? hoursBefore(now, 362) : published;
    const createdAt = hoursBefore(initial, 1);
    const cover = media.get(listingCoverMediaKey(listing))!;
    const images = listing.gallery ? [cover, media.get('listing-gallery-' + key)!] : [cover];
    const moderation = scenario === 'hidden' || scenario === 'removed';
    const title = '[Demo] ' + listing.title;
    properties.push(row('properties', key, {
      title, description: listing.description, price: listing.price, areaSize: listing.size,
      areaUnit: listing.unit ?? AreaUnit.MARLA, purpose: purposeFor(listing), propertyType: propertyType(listing.group),
      location: { city: 'Lahore', area, address: 'Synthetic viewing point ' + (index + 1) + ', ' + area },
      agentId, features: {
        bedrooms: listing.beds ?? 0, bathrooms: listing.baths ?? 0,
        parkingSpaces: listing.group === 'houses' ? 2 : 0, nearby: ['market', 'mosque'],
        ...(key === 'pause-me' ? { furnished: true, furnishing: 'Furnished' } : {}),
      },
      status: scenario === 'inventory' ? PropertyStatus.AVAILABLE : PropertyStatus.PUBLISHED,
      inventoryStatus: 'available',
      images: images.map(image => image.url), imageMetadata: images.map(({ url, filename, contentType, size, checksum }, order) => ({
        url, filename, contentType, size, checksum, order, isCover: order === 0, uploadedAt: createdAt,
      })),
      adminHidden: scenario === 'hidden', adminRemoved: scenario === 'removed', agentArchived: scenario === 'archived',
      ...(moderation ? { adminModerationReason: 'Synthetic moderation scenario', moderatedBy: demoId('accounts', 'admin'), moderatedAt: now } : {}),
      ...(scenario === 'archived' ? { agentArchivedAt: now, agentArchivedBy: agentId } : {}),
      createdAt, updatedAt: now,
    }, { title }));
    if (scenario === 'inventory') return;
    const publication = publicationDates(published);
    const ad = {
      propertyId, agentId, submittedAt: initial, approvedAt: initial, status: Ad.PUBLISHED,
      ...firstPublicationFields(initial, String(agentId), 'agent'), ...publication, publicationEventPending: false,
      createdAt: initial, updatedAt: now,
    };
    const event = (type: Event, at: Date, extra: Fields, system = false) => {
      const dedupeKey = type === Event.PUBLISHED ? 'published' : type + ':' + at.toISOString();
      events.push(row('availabilityEvents', key + ':' + type, {
        propertyId, advertisementId, type, dedupeKey, occurredAt: at,
        actorRole: system ? 'system' : 'agent', ...(!system ? { actorId: agentId } : {}),
        createdAt: at, updatedAt: at, ...extra,
      }, { advertisementId, dedupeKey }));
    };
    const notify = (suffix: string, type: string, title: string, message: string, at: Date, dedupeKey: string, read = false) => {
      notifications.push(notice(key + ':' + suffix, owner, type, title, message,
        '/agent/ads', 'property', String(propertyId), dedupeKey, at, read));
    };

    event(Event.PUBLISHED, initial, { expiresAt: after(initial, LISTING_VALIDITY_MS), nextDeadline: after(initial, AVAILABILITY_CONFIRMATION_MS) });
    if (scenario === 'confirmed') {
      const confirmed = hoursBefore(now, 6);
      Object.assign(ad, {
        lastAvailabilityConfirmedAt: confirmed, lastAvailabilityConfirmedBy: agentId, lastAvailabilityConfirmerRole: 'agent',
        previousConfirmationDeadline: publication.nextAvailabilityConfirmationAt,
        nextAvailabilityConfirmationAt: after(confirmed, AVAILABILITY_CONFIRMATION_MS),
      });
      event(Event.CONFIRMED, confirmed, {
        expiresAt: publication.expiresAt, previousDeadline: publication.nextAvailabilityConfirmationAt,
        nextDeadline: after(confirmed, AVAILABILITY_CONFIRMATION_MS),
      });
    }
    if (scenario === 'expired' || scenario === 'renewed') {
      const oldExpiry = after(initial, LISTING_VALIDITY_MS);
      event(Event.EXPIRED, oldExpiry, { expiresAt: oldExpiry }, true);
      notify('expired', 'listing_expired', 'Listing expired', 'This demo listing reached its 14-day expiry.',
        oldExpiry, 'listing-expired:' + advertisementId + ':' + oldExpiry.toISOString(), scenario === 'renewed');
      if (scenario === 'expired') {
        Object.assign(ad, { status: Ad.ENDED, endedAt: oldExpiry, expiredAt: oldExpiry, expiryProcessedAt: oldExpiry });
      } else {
        Object.assign(ad, { lastRenewedAt: published, lastRenewedBy: agentId, renewalProcessedAt: published, previousRenewalExpiry: oldExpiry });
        event(Event.RENEWED, published, { previousExpiry: oldExpiry, expiresAt: publication.expiresAt,
          nextDeadline: publication.nextAvailabilityConfirmationAt });
        notify('renewed', 'listing_renewed', 'Listing renewed', 'Your demo listing was renewed for 14 days.',
          published, 'listing-renewed:' + advertisementId + ':' + published.toISOString(), true);
      }
    }
    if (scenario === 'due') {
      const deadline = publication.nextAvailabilityConfirmationAt;
      Object.assign(ad, { confirmationReminderNotifiedAt: deadline });
      notify('due', 'listing_confirmation_due', 'Confirm listing availability', 'Open My Ads to confirm your listing.',
        deadline, 'listing_confirmation_due:' + advertisementId + ':' + deadline.toISOString());
    }
    if (scenario === 'expiring') {
      Object.assign(ad, { upcomingExpiryNotifiedAt: now });
      notify('expiring', 'listing_expiry_upcoming', 'Listing expires soon', 'This advertisement has less than one day remaining.',
        now, 'listing_expiry_upcoming:' + advertisementId + ':' + publication.expiresAt.toISOString());
    }
    if (scenario === 'paused') Object.assign(ad, { status: Ad.PAUSED, pausedAt: now });
    if (scenario === 'archived') Object.assign(ad, { status: Ad.ENDED, endedAt: now });
    if (scenario === 'removed') Object.assign(ad, { status: Ad.REMOVED, endedAt: now });
    advertisements.push(row('advertisements', key, ad, { propertyId }));
  });
  return [...properties, ...advertisements, ...events, ...notifications];
}
