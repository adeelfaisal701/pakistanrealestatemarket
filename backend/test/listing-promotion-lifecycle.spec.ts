import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Types } from 'mongoose';
import { listingPromotionState, newPromotionExpiry } from '../src/modules/promotions/listing-promotion-lifecycle';
import { listingPackages, listingPackageKeys } from '../src/modules/promotions/listing-credit.constants';
import { PropertyAdvertisementStatus } from '../src/modules/properties/schemas/property-advertisement.schema';

const day = 86_400_000;
const startsAt = new Date('2026-11-28T08:00:00.000Z');
const daysFromStart = (days: number) => new Date(startsAt.getTime() + days * day);
const promotion = {
  package: 'prime' as const, transactionId: new Types.ObjectId(), publishedAt: startsAt,
  activatedAt: startsAt, expiresAt: daysFromStart(7),
};
const advertisement = {
  status: PropertyAdvertisementStatus.PUBLISHED,
  publishedAt: startsAt, expiresAt: daysFromStart(14), creditPromotion: promotion,
};

test('new promotions use approved terms capped by the existing advertisement expiry', () => {
  assert.deepEqual(listingPackageKeys.map((key) => listingPackages[key].durationDays), [3, 7, 15]);
  assert.deepEqual(listingPackageKeys.map((key) => newPromotionExpiry(advertisement, key, startsAt)), [
    daysFromStart(3), daysFromStart(7), daysFromStart(14),
  ]);
  assert.equal(newPromotionExpiry(advertisement, 'featured', daysFromStart(14)), null);
  assert.equal(newPromotionExpiry({ ...advertisement, expiresAt: new Date(NaN) }, 'featured', startsAt), null);
  assert.deepEqual(newPromotionExpiry({ publishedAt: startsAt }, 'elite', startsAt), daysFromStart(14));
});

test('promotion time is server-derived and clipped before it can extend ad validity', () => {
  const running = listingPromotionState({ ...advertisement, expiresAt: daysFromStart(5) }, ['prime'], daysFromStart(2));
  assert.equal(running.status, 'active');
  assert.equal(running.remainingMs, 3 * day);
  assert.equal(running.consumedMs, 2 * day);
  assert.deepEqual(running.expiresAt, daysFromStart(5));
  assert.equal(running.creditAdjustment, null);
  assert.equal(running.eligibleCreditReturn, null);
  assert.equal(running.changesEnabled, false);
  const elapsed = listingPromotionState({ ...advertisement, expiresAt: daysFromStart(5) }, ['prime'], daysFromStart(5));
  assert.equal(elapsed.status, 'expired');
  assert.equal(elapsed.remainingMs, 0);
  assert.equal(elapsed.canRevoke, false);
});

test('invalid dates and an old publication cannot acquire an active term', () => {
  assert.equal(listingPromotionState({ ...advertisement, creditPromotion: { ...promotion, expiresAt: undefined } }, ['prime'], daysFromStart(1)).status, 'inactive');
  assert.equal(listingPromotionState({ ...advertisement, publishedAt: daysFromStart(1) }, ['prime'], daysFromStart(2)).status, 'inactive');
  const legacy = listingPromotionState({ ...advertisement, creditPromotion: { ...promotion, expiresAt: daysFromStart(14) } }, ['prime'], daysFromStart(8));
  assert.equal(legacy.status, 'active');
  assert.equal(legacy.remainingMs, 6 * day);
});

test('disabled packages are suspended and revocation stops the remaining term without returning credits', () => {
  const suspended = listingPromotionState(advertisement, [], daysFromStart(3));
  assert.equal(suspended.status, 'suspended');
  assert.equal(suspended.remainingMs, 4 * day);
  const revoked = listingPromotionState({
    ...advertisement, creditPromotion: { ...promotion, status: 'revoked', revokedAt: daysFromStart(2) },
  }, ['prime'], daysFromStart(3));
  assert.equal(revoked.status, 'revoked');
  assert.equal(revoked.consumedMs, 2 * day);
  assert.equal(revoked.remainingMs, 0);
  assert.equal(revoked.eligibleCreditReturn, null);
  assert.equal(revoked.canRevoke, false);
});
