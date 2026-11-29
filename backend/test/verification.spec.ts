import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Types } from 'mongoose';
import * as passport from 'passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { UsersService } from '../src/modules/users/users.service';
import { MaintenanceImageStorageService } from '../src/modules/maintenance/maintenance-image-storage.service';
import { AdminVerificationController, VerificationController } from '../src/modules/verification/verification.controller';
import { verificationIdentity } from '../src/modules/verification/verification-identity';
import { VerificationRequestSchema } from '../src/modules/verification/verification.schema';
import { VerificationService } from '../src/modules/verification/verification.service';

const id = () => new Types.ObjectId();
const matches = (row, filter) => Object.entries(filter).every(([key, value]) => {
  if (key === 'attempts.revision') return row.attempts.some(attempt => attempt.revision === value);
  if (key === 'applicantId') {
    const filterValues = (value as { $in?: unknown[] }).$in ?? [value];
    return filterValues.some(candidate => typeof candidate === typeof row[key] && String(candidate) === String(row[key]));
  }
  return String(row[key]) === String(value);
});
function query<T>(execute: () => T) {
  return { exec: async () => execute(), select() { return this; }, lean() { return this; },
    sort() { return this; }, skip() { return this; }, limit() { return this; } };
}

function fixture() {
  const agent = { _id: id(), name: 'Agent One', avatarUrl: '/profile.jpg', agencyAddress: 'Office', agencyName: 'Example Agency', role: 'agent', accountStatus: 'active' };
  const peer = { ...agent, name: 'Agent Two', _id: id() };
  const actor = String(agent._id);
  const reviewer = String(id());
  const agency = { _id: id(), name: 'Example Agency', normalizedName: 'example agency', officeAddress: 'Office', status: 'active' };
  const records = [];
  const notifications = [];
  const readDocuments = [];
  const discarded = [];
  let saved = 0;
  const requestModel = {
    find: (filter) => query(() => records.filter((row) => matches(row, filter))),
    findById: (requestId) => query(() => records.find((row) => String(row._id) === requestId)),
    findOne: (filter) => query(() => records.find((row) => matches(row, filter))),
    exists: (filter) => query(() => records.some((row) => matches(row, filter))),
    findOneAndUpdate: (filter, update, options) => query(() => {
      let row = records.find((record) => matches(record, filter));
      if (!row) {
        if (!options.upsert) return null;
        if (records.some((record) => record.kind === filter.kind && String(record.subjectId) === String(filter.subjectId))) {
          throw Object.assign(new Error('duplicate'), { code: 11000 });
        }
        row = { _id: id(), attempts: [], ...filter, ...update.$setOnInsert };
        records.push(row);
      }
      for (const [key, value] of Object.entries(update.$set)) {
        if (key.startsWith('attempts.$.')) row.attempts.at(-1)[key.slice('attempts.$.'.length)] = value;
        else row[key] = value;
      }
      if (update.$push) row.attempts.push(update.$push.attempts);
      return row;
    }),
  };
  const users = { findOne: (filter) => query(() => [agent, peer].find((value) => matches(value, filter))) };
  const agencies = { findOne: (filter) => query(() => matches(agency, filter) ? agency : null) };
  const service = new VerificationService(requestModel as never, users as never, agencies as never, {
    save: async (_file, scope) => {
      assert.equal(scope, 'verification');
      return { filename: 'document-' + ++saved };
    },
    discard: async (filename) => { discarded.push(filename); },
    read: async (filename, scope) => {
      readDocuments.push({ filename, scope });
      return { buffer: Buffer.from(filename), contentType: 'image/png' };
    },
  } as never, {
    notifyUser: async (recipient, input) => { notifications.push({ recipient: String(recipient), ...input }); },
  } as never);
  return { service, agent, actor, reviewer, agency, peer, records, notifications, readDocuments, discarded };
}

test('agent can submit, read their own document, correct rejection and resubmit with original history retained', async () => {
  const { service, actor, reviewer, notifications, peer, readDocuments, records } = fixture();
  const initial = await service.getOwn('agent', actor);
  assert.equal(initial.status, 'not_submitted');
  const first = await service.submit('agent', actor, 'Professional reference', {} as never);
  assert.equal(first.status, 'pending');
  assert.equal(first.revision, 1);
  assert.equal('filename' in first.attempts[0], false);
  assert.ok(records[0].applicantId instanceof Types.ObjectId);
  await assert.rejects(service.readOwnDocument('agent', String(peer._id), 1), /not found/);
  await service.readOwnDocument('agent', actor, 1);
  assert.deepEqual(readDocuments, [{ filename: 'document-1', scope: 'verification' }]);
  await assert.rejects(service.review(first.id, reviewer, { decision: 'rejected', revision: 1, reason: '  ' }), /reason is required/);
  const rejected = await service.review(first.id, reviewer, { decision: 'rejected', revision: 1, reason: 'Upload a clearer image.' });
  assert.equal(rejected.attempts[0].reviewerId, reviewer);
  const own = await service.getOwn('agent', actor);
  assert.equal(own.attempts[0].reason, 'Upload a clearer image.');
  assert.equal('reviewerId' in own.attempts[0], false);
  records[0].applicantId = String(records[0].applicantId);
  const second = await service.submit('agent', actor, 'Clearer professional reference', {} as never);
  assert.equal(second.revision, 2);
  assert.equal(second.attempts.length, 2);
  assert.equal(second.attempts[0].reason, 'Upload a clearer image.');
  await assert.rejects(service.review(first.id, reviewer, { decision: 'verified', revision: 1 }), /no longer pending/);
  const approved = await service.review(first.id, reviewer, { decision: 'verified', revision: 2 });
  assert.equal(approved.status, 'verified');
  await assert.rejects(service.submit('agent', actor, 'Cannot override approval', {} as never), /new or rejected/);
  assert.deepEqual(notifications.map(({ type }) => type), [
    'verification.submitted', 'verification.rejected', 'verification.resubmitted', 'verification.verified',
  ]);
  assert.ok(notifications.every((notice) => notice.recipient === actor && notice.link === '/agent/verification?kind=agent'));
  assert.equal(new Set(notifications.map(({ dedupeKey }) => dedupeKey)).size, 4);
});

test('agency delegation is explicit and a same-name peer cannot submit or read evidence', async () => {
  const { service, actor, reviewer, peer, agency, notifications } = fixture();
  assert.equal((await service.getOwn('agency', actor)).eligible, false);
  await assert.rejects(service.submit('agency', actor, 'Agency letter', {} as never), /designate/);
  await service.designateAgencyApplicant({ agencyName: agency.name, agentId: actor });
  const request = await service.submit('agency', actor, 'Agency authorization letter', {} as never);
  const peerId = String(peer._id);
  await assert.rejects(service.submit('agency', peerId, 'Another letter', {} as never), /designate/);
  await assert.rejects(service.readOwnDocument('agency', peerId, 1), /not found/);
  await assert.rejects(service.designateAgencyApplicant({ agencyName: agency.name, agentId: peerId }), /already has/);
  assert.equal((await service.list({ kind: 'agent', page: 1 })).items.length, 0);
  assert.equal((await service.list({ kind: 'agency', page: 1 })).items[0].id, request.id);
  assert.equal((await service.list({ status: 'verified', page: 1 })).items.length, 0);
  await service.readAdminDocument(request.id, 1);
  await service.review(request.id, reviewer, { decision: 'verified', revision: 1 });
  assert.equal((await service.list({ status: 'verified', page: 1 })).items[0].status, 'verified');
  assert.ok(notifications.every((notice) => notice.recipient === actor && notice.link === '/agent/verification?kind=agency'));
});

test('duplicate submissions and conflicting reviews each commit once', async () => {
  const { service, actor, reviewer, notifications, discarded } = fixture();
  const results = await Promise.allSettled([
    service.submit('agent', actor, 'First', {} as never),
    service.submit('agent', actor, 'Second', {} as never),
  ]);
  const successful = results.filter((result) => result.status === 'fulfilled');
  assert.equal(successful.length, 1);
  assert.equal(discarded.length, 1);
  const request = successful[0].value;
  const reviews = await Promise.allSettled([
    service.review(request.id, reviewer, { decision: 'verified', revision: 1 }),
    service.review(request.id, reviewer, { decision: 'rejected', revision: 1, reason: 'No match' }),
  ]);
  assert.equal(reviews.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(notifications.length, 2);
  assert.ok(VerificationRequestSchema.indexes().some(([keys, options]) => keys.kind === 1 && keys.subjectId === 1 && options.unique));
});

test('document endpoints use guarded role-specific controllers and transmit private bytes', async () => {
  for (const [controller, role] of [[VerificationController, 'agent'], [AdminVerificationController, 'admin']] as const) {
    assert.deepEqual(Reflect.getMetadata(ROLES_KEY, controller), [role]);
    assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, controller), [JwtAuthGuard, RolesGuard]);
  }
  const { service, actor } = fixture();
  await service.submit('agent', actor, 'Reference', {} as never);
  const headers = {};
  let body: Buffer;
  const response = { set(values) { Object.assign(headers, values); return this; }, send(value) { body = value; } };
  await new VerificationController(service).document('agent', actor, 1, response as never);
  assert.equal(headers['Cache-Control'], 'private, no-store');
  assert.equal(headers['Content-Disposition'], 'attachment');
  assert.ok(Buffer.isBuffer(body));
});

test('public agent badge reflects approved matching identity and omits private review fields', async () => {
  const agent = { _id: id(), name: 'Agent', isVerified: false, verificationStatus: 'unverified' };
  let approval = { subjectId: agent._id, identityDigest: verificationIdentity({ name: agent.name }), attempts: [{ filename: 'private', reason: 'private' }] };
  let filter;
  const users = new UsersService(
    { findOne: () => query(() => agent) } as never,
    {} as never,
    { find: (criteria) => { filter = criteria; return query(() => approval ? [approval] : []); } } as never,
  );
  const verified = await users.findPublicAgent(String(agent._id));
  assert.equal(filter.status, 'verified');
  assert.equal(verified.isVerified, true);
  assert.equal('attempts' in verified, false);
  assert.equal('identityDigest' in verified, false);
  agent.name = 'Different Name';
  assert.equal((await users.findPublicAgent(String(agent._id))).isVerified, false);
  approval = null;
  assert.equal((await users.findPublicAgent(String(agent._id))).isVerified, false);
});

test('public agency badge follows the approved agency profile identity', async () => {
  const agency = { _id: id(), name: 'Agency', status: 'active', officeAddress: 'Office one', email: 'team@example.test' };
  const agent = { _id: id(), name: 'Agent', agencyName: agency.name };
  const approval = { subjectId: agency._id, identityDigest: verificationIdentity(agency) };
  const users = new UsersService(
    { find: () => query(() => [agent]) } as never,
    { findOne: () => query(() => agency) } as never,
    { find: (filter) => query(() => filter.kind === 'agency' ? [approval] : []) } as never,
  );
  assert.equal((await users.findPublicAgency(agency.name)).isVerified, true);
  agency.officeAddress = 'Different office';
  assert.equal((await users.findPublicAgency(agency.name)).isVerified, undefined);
});

test('verification uploads validate and remain outside the maintenance image namespace', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ghar-safar-verification-'));
  const originalStorage = process.env.MAINTENANCE_IMAGE_STORAGE_DIR;
  delete process.env.MAINTENANCE_IMAGE_STORAGE_DIR;
  const store = new MaintenanceImageStorageService(new ConfigService({ propertyImages: { storageDir: root } }));
  if (originalStorage !== undefined) process.env.MAINTENANCE_IMAGE_STORAGE_DIR = originalStorage;
  const sharp = require('sharp');
  let filename: string;
  try {
    const buffer = await sharp({ create: { width: 12, height: 12, channels: 3, background: 'white' } }).png().toBuffer();
    await assert.rejects(store.save({
      buffer, size: buffer.length, mimetype: 'image/jpeg', originalname: 'evidence.jpg',
    }, 'verification'), /unsupported image/i);
    filename = (await store.save({
      buffer, size: buffer.length, mimetype: 'image/png', originalname: 'evidence.png',
    }, 'verification')).filename;
    await assert.rejects(store.read(filename), /not found/);
    const result = await store.read(filename, 'verification');
    assert.equal(result.contentType, 'image/png');
    assert.equal((await sharp(result.buffer).metadata()).width, 12);
  } finally {
    if (filename) await store.discard(filename, 'verification');
    await rmdir(join(root, 'maintenance-private', 'verification')).catch(() => undefined);
    await rmdir(join(root, 'maintenance-private')).catch(() => undefined);
    await rmdir(root);
  }
});

test('HTTP verifies multipart submission, role boundaries and private evidence delivery', async (t) => {
  const { service, actor, peer, reviewer } = fixture();
  @Module({
    controllers: [VerificationController, AdminVerificationController],
    providers: [{ provide: VerificationService, useValue: service }],
  })
  class VerificationTestModule {}
  const secret = id().toHexString();
  const jwt = new JwtService({ secret });
  passport.use('jwt', new Strategy(
    { jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: secret },
    (payload, done) => done(null, payload),
  ));
  t.after(() => { passport.unuse('jwt'); });
  const app = await NestFactory.create(VerificationTestModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new TransformInterceptor());
  await app.listen(0, '127.0.0.1');
  const base = (await app.getUrl()) + '/api/v1';
  const headers = (accountId: string, role = 'agent') => ({
    authorization: 'Bearer ' + jwt.sign({ id: accountId, role, profileComplete: true }),
  });
  const form = new FormData();
  form.append('information', '  Professional reference  ');
  form.append('document', new Blob(['mock bytes'], { type: 'image/png' }), 'reference.png');
  const submit = await fetch(base + '/verification/agent', { method: 'POST', body: form, headers: headers(actor) });
  assert.equal(submit.status, 201);
  const request = (await submit.json()).data;
  assert.equal(request.attempts[0].information, 'Professional reference');
  const selfVerification = await fetch(base + '/admin/verification/' + request.id + '/review', {
    method: 'PATCH', headers: { ...headers(actor), 'content-type': 'application/json' },
    body: JSON.stringify({ decision: 'verified', revision: 1 }),
  });
  assert.equal(selfVerification.status, 403);
  const own = base + '/verification/agent/documents/1';
  assert.equal((await fetch(own)).status, 401);
  assert.equal((await fetch(own, { headers: headers(String(peer._id)) })).status, 404);
  const evidence = await fetch(base + '/admin/verification/' + request.id + '/documents/1', { headers: headers(reviewer, 'admin') });
  assert.equal(evidence.status, 200);
  assert.equal(evidence.headers.get('cache-control'), 'private, no-store');
  assert.equal(evidence.headers.get('content-type'), 'image/png');
  assert.equal(await evidence.text(), 'document-1');
  const review = await fetch(base + '/admin/verification/' + request.id + '/review', {
    method: 'PATCH', headers: { ...headers(reviewer, 'admin'), 'content-type': 'application/json' },
    body: JSON.stringify({ decision: 'verified', revision: 1 }),
  });
  assert.equal(review.status, 200);
  assert.equal((await review.json()).data.status, 'verified');
});
