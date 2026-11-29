import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import mongoose = require('mongoose');
import { buildMedia, mediaOwnership, removableMedia } from '../src/database/demo-seed/demo-media';
import { demoId, demoModels, DemoRow, validateRows } from '../src/database/demo-seed/demo-records';
import { buildRows, checkRecord, recordOwnership, summarize } from '../src/database/demo-seed/demo-seed';
import { assertLocalReplicaSet, demoDatabase, demoReplicaSet, resolveDemoTarget } from '../src/database/demo-seed/demo-target';
import { AreaUnit, PropertyType } from '../src/modules/properties/schemas/property.schema';
import { LISTING_VALIDITY_MS } from '../src/modules/properties/property-availability';
import { verificationIdentity } from '../src/modules/verification/verification-identity';
import { agencyProfile } from '../src/database/demo-seed/demo-seed-data';

const now = new Date('2026-11-29T07:00:00.000Z');
const host = '127.0.0.1:27167';
const args = ['--confirm-database=' + demoDatabase];
const env = {
  NODE_ENV: 'test', ALLOW_DEMO_SEED: 'true', DEMO_SEED_PASSWORD: 'synthetic-local-only',
  DEMO_SEED_URI: 'mongodb://' + host + '/' + demoDatabase + '?replicaSet=' + demoReplicaSet + '&directConnection=true',
};
const localHello = {
  setName: demoReplicaSet, isWritablePrimary: true, logicalSessionTimeoutMinutes: 30,
  me: host, primary: host, hosts: [host],
};

test('CLI guard accepts only an explicit loopback single-host test URI and confirmation', () => {
  assert.equal(resolveDemoTarget(env, args).host, host);
  for (const uri of [
    env.DEMO_SEED_URI.replace(host, 'db.example.invalid:27167'),
    env.DEMO_SEED_URI.replace('127.0.0.1', '127.1'),
    env.DEMO_SEED_URI.replace(host, host + ',db.example.invalid:27167'),
    env.DEMO_SEED_URI.replace('mongodb:', 'mongodb+srv:'),
    env.DEMO_SEED_URI.replace('mongodb://', 'mongodb://admin:local@'),
    env.DEMO_SEED_URI.replace(demoDatabase, 'main'),
    env.DEMO_SEED_URI.replace(demoReplicaSet, 'rs0'),
    env.DEMO_SEED_URI.replace('&directConnection=true', ''),
    env.DEMO_SEED_URI + '&tls=true',
  ]) {
    assert.throws(() => resolveDemoTarget({ ...env, DEMO_SEED_URI: uri }, args));
  }
  assert.throws(() => resolveDemoTarget(env, []));
  assert.throws(() => resolveDemoTarget(env, [...args, '--allow-remote']));
  for (const override of [{ NODE_ENV: 'production' }, { VERCEL_ENV: 'Production' }, { ALLOW_DEMO_SEED: '' },
    { DEMO_SEED_URI: undefined, MONGODB_URI: env.DEMO_SEED_URI }, { DEMO_SEED_PASSWORD: 'short' }]) {
    assert.throws(() => resolveDemoTarget({ ...env, ...override }, args));
  }
});

test('server handshake refuses standalones, secondaries, remote members and incorrect replica sets', () => {
  assert.doesNotThrow(() => assertLocalReplicaSet(localHello, host));
  for (const override of [{ setName: undefined }, { isWritablePrimary: false }, { me: 'localhost:27167' },
    { primary: 'localhost:27167' }, { hosts: [host, 'remote.invalid:27167'] }, { msg: 'isdbgrid' },
    { logicalSessionTimeoutMinutes: undefined }, { passives: ['other.invalid:27167'] }]) {
    assert.throws(() => assertLocalReplicaSet({ ...localHello, ...override }, host));
  }
});

const mediaPlan = buildMedia();
async function fixtures() {
  return buildRows(await mediaPlan, now, 'offline-schema-hash', 'offline-admin-schema-hash');
}
const find = (rows: DemoRow[], kind: DemoRow['kind'], key: string) => rows.find(row => row.kind === kind && row.key === key)!;

test('the complete fixture validates with real disconnected Mongoose schemas', async () => {
  const connection = mongoose.createConnection();
  try {
    const raw = await fixtures();
    const validated = await validateRows(raw, demoModels(connection));
    const counts = summarize(validated);
    assert.deepEqual(Object.fromEntries(Object.entries(counts).map(([kind, count]) => [kind, count.unchanged])), {
      accounts: 12, agencies: 3, projects: 2, properties: 18, advertisements: 17, availabilityEvents: 21,
      verifications: 8, wallets: 6, creditTransactions: 7, technicianProfiles: 2, maintenanceRequests: 6,
      buyerNotifications: 2, notifications: 29,
    });
    const roles = validated.filter(item => item.kind === 'accounts').map(item => item.fields.role);
    assert.equal(roles.filter(role => role === 'agent').length, 6);
    assert.equal(roles.filter(role => role === 'technician').length, 2);
    assert.equal(roles.filter(role => role === 'buyer').length, 3);
    assert.equal(roles.filter(role => role === 'admin').length, 1);
    assert.equal(connection.readyState, 0);
  } finally { await connection.close(); }
});

test('stable ownership refuses collisions, preserves modified records and classifies exact counts', async () => {
  const rows = await fixtures();
  const item = find(rows, 'accounts', 'admin');
  const owner = recordOwnership(item);
  assert.equal(checkRecord(item, null, null, null), 'create');
  const modified = { ...item.fields, passwordHash: 'changed-by-a-test-admin' };
  assert.equal(checkRecord(item, owner, modified, null), 'unchanged');
  assert.throws(() => checkRecord(item, null, modified, null));
  assert.throws(() => checkRecord(item, owner, null, null));
  assert.throws(() => checkRecord(item, { ...owner, namespace: 'legacy' }, modified, null));
  assert.throws(() => checkRecord(item, null, null, { _id: demoId('accounts', 'other') }));
  assert.deepEqual(summarize([item], new Set([String(item.fields._id)])), { accounts: { created: 1, updated: 0, unchanged: 0 } });
  assert.equal(String((await fixtures())[0].fields._id), String(rows[0].fields._id));
});

test('listing lifecycle follows 14-day validity, preserves ownership and leaves normal-ranking inventory', async () => {
  const rows = await fixtures();
  const inventory = rows.filter(item => item.kind === 'properties');
  assert.deepEqual(new Set(inventory.map(item => item.fields.propertyType)), new Set([PropertyType.HOUSE, PropertyType.PLOT, PropertyType.FLAT, PropertyType.COMMERCIAL]));
  assert.equal(find(rows, 'properties', 'canal-flat').fields.areaUnit, AreaUnit.SQFT);
  let publiclyEligible = 0;
  for (const item of rows.filter(item => item.kind === 'advertisements')) {
    const ad = item.fields;
    const listing = find(rows, 'properties', item.key).fields;
    assert.equal(String(ad.propertyId), String(listing._id));
    assert.equal(String(ad.agentId), String(listing.agentId));
    assert.ok([ad.publishedAt, ad.expiresAt].every(date => date instanceof Date));
    assert.equal(Number(ad.expiresAt) - Number(ad.publishedAt), LISTING_VALIDITY_MS);
    assert.equal(ad.creditPromotion, undefined);
    if (ad.status === 'published' && Number(ad.expiresAt) > Number(now) && !ad.expiredAt &&
        !listing.adminHidden && !listing.adminRemoved && !listing.agentArchived) publiclyEligible++;
  }
  assert.equal(publiclyEligible, 12);
  const expired = find(rows, 'advertisements', 'renew-me').fields;
  assert.equal(expired.status, 'ended');
  assert.ok(Number(expired.expiredAt) < Number(now));
  assert.equal(Number(expired.expiredAt), Number(expired.expiryProcessedAt));
  assert.ok(find(rows, 'advertisements', 'canal-flat').fields.lastAvailabilityConfirmedAt);
  assert.ok(find(rows, 'advertisements', 'studio-office').fields.renewalProcessedAt);
});

test('media bytes are valid local PNGs, listing files are distinct, and evidence stays private', async () => {
  const media = await mediaPlan;
  const rows = await fixtures();
  for (const image of media.values()) {
    assert.match(image.filename, /^[a-f0-9-]{36}\.png$/);
    assert.equal(image.bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(image.size, image.bytes.length);
    if (image.private) assert.equal(image.url, undefined);
    else assert.equal(image.url, '/api/v1/properties/images/' + image.filename);
  }
  const listings = rows.filter(item => item.kind === 'properties');
  const covers = listings.map(item => mediaOwnership((item.fields.images as string[])[0], media.values())[0]?.checksum);
  assert.ok(covers.every(Boolean));
  assert.equal(new Set(covers).size, 18);
  const agentAvatars = rows.filter(item => item.kind === 'accounts' && item.fields.avatarUrl)
    .map(item => mediaOwnership(item.fields.avatarUrl, media.values())[0]?.checksum);
  assert.equal(agentAvatars.length, 6);
  assert.ok(agentAvatars.every(Boolean));
  assert.equal(new Set(agentAvatars).size, 6);
  const agencies = rows.filter(item => item.kind === 'agencies');
  assert.equal(agencies.length, 3);
  const agencyChecksums = new Set<string>();
  for (const agency of agencies) {
    const owned = mediaOwnership(agency.fields, media.values());
    assert.equal(owned.length, 3);
    assert.ok(owned.every(image => !image.private));
    owned.forEach(image => agencyChecksums.add(image.checksum));
    assert.ok(owned.some(image => agency.fields.logoUrl === '/api/v1/properties/images/' + image.filename));
    assert.ok(owned.some(image => agency.fields.coverImageUrl === '/api/v1/properties/images/' + image.filename));
    assert.notEqual(agency.fields.logoUrl, agency.fields.coverImageUrl);
  }
  assert.equal(agencyChecksums.size, 9);
  const galleryUrls = listings.flatMap(item => item.fields.images as string[]);
  assert.equal(galleryUrls.length, 22);
  assert.equal(galleryUrls.length, new Set(galleryUrls).size);
  assert.equal(new Set(mediaOwnership(galleryUrls, media.values()).map(image => image.checksum)).size, 22);
  const keys = [...media.values()].map(item => item.url).filter(Boolean);
  assert.ok(galleryUrls.every(url => keys.includes(url)));
  const verified = find(rows, 'verifications', 'canal:agency').fields;
  assert.equal(verified.identityDigest, verificationIdentity(agencyProfile('canal')));
  const resubmitted = find(rows, 'verifications', 'courtyard:agency').fields;
  assert.equal(resubmitted.status, 'pending');
  assert.equal(resubmitted.revision, 2);
  assert.equal(media.get('evidence')?.private, true);
  assert.equal(media.get('evidence-revised')?.private, true);
  assert.deepEqual((resubmitted.attempts as { filename: string }[]).map(attempt => attempt.filename),
    [media.get('evidence')!.filename, media.get('evidence-revised')!.filename]);
});

test('media cleanup planning preserves shared, missing and modified media', async () => {
  const media = await mediaPlan;
  const evidence = media.get('evidence')!;
  const shared = media.get('avatar-0')!;
  const modified = media.get('avatar-1')!;
  const owned = mediaOwnership([shared.url, modified.url, evidence.filename], media.values());
  const verified = new Map([
    ['public/' + shared.filename, shared.checksum],
    ['public/' + modified.filename, 'different'],
    ['private/' + evidence.filename, evidence.checksum],
  ]);
  assert.deepEqual(removableMedia(owned, undefined, verified), []);
  const surviving = new Set([shared.filename]);
  assert.deepEqual(removableMedia(owned, surviving, verified).map(image => image.filename), [evidence.filename]);
  assert.deepEqual(removableMedia(owned, surviving, new Map()), []);
});

test('wallet balances reconcile only admin training adjustments and notifications suppress push', async () => {
  const rows = await fixtures();
  const credits = rows.filter(item => item.kind === 'creditTransactions');
  for (const { fields: wallet } of rows.filter(item => item.kind === 'wallets')) {
    let balance = 0;
    for (const { fields: credit } of credits.filter(item =>
      item.fields.kind === wallet.kind && String(item.fields.accountId) === String(wallet.accountId))) {
      assert.equal(String(credit.actorId), String(demoId('accounts', 'admin')));
      assert.equal(credit.balanceBefore, balance);
      balance += Number(credit.amount);
      assert.equal(credit.balanceAfter, balance);
      assert.notEqual(credit.operation, 'activation');
    }
    assert.equal(wallet.balance, balance);
  }
  assert.equal(find(rows, 'wallets', 'agent:zoya').fields.balance, 0);
  const notifications = rows.filter(item => item.kind === 'notifications' || item.kind === 'buyerNotifications');
  assert.ok(notifications.every(item => item.fields.pushPending === false));
  assert.ok(notifications.some(item => item.fields.readAt === null));
  assert.ok(notifications.some(item => item.fields.readAt instanceof Date));
});
