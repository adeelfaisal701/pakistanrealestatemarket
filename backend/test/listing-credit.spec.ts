import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { ConflictException, Module, ValidationPipe } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Types } from 'mongoose';
import * as passport from 'passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { AdminListingCreditController, ListingCreditController } from '../src/modules/promotions/listing-credit.controller';
import { ListingCreditService } from '../src/modules/promotions/listing-credit.service';
import { ListingPackageSettingsSchema, CreditTransactionSchema, CreditWalletSchema } from '../src/modules/promotions/schemas/listing-credit.schema';

type Row = Record<string, any>;
const id = () => new Types.ObjectId();
const clone = (value) => {
  if (value instanceof Date || value instanceof Types.ObjectId || value == null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(clone);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)]));
};
const field = (row: Row, path: string) => path.split('.').reduce((item, key) => item?.[key], row);
const equals = (left, right) => left instanceof Types.ObjectId || right instanceof Types.ObjectId
  ? String(left) === String(right)
  : left instanceof Date || right instanceof Date ? left?.getTime?.() === right?.getTime?.() : left === right;
function matches(row: Row, filter: Row) {
  return Object.entries(filter).every(([key, value]) => {
    if (key === '$or') return value.some((item) => matches(row, item));
    const current = field(row, key);
    if (value === null) return current == null;
    if (value && typeof value === 'object' && !(value instanceof Date) && !(value instanceof Types.ObjectId)) {
      return Object.entries(value).every(([operator, target]) => {
        switch (operator) {
          case '$exists': return (current !== undefined) === target;
          case '$ne': return !equals(current, target);
          case '$type': return target === 'date' && current instanceof Date;
          case '$gt': return current > target;
          case '$lte': return current <= target;
          case '$in': return (target as unknown[]).some((item) => equals(current, item));
          default: throw new Error('Unsupported test filter ' + operator);
        }
      });
    }
    return equals(current, value);
  });
}
function query<T>(fn: () => T) {
  return { exec: async () => clone(fn()), session() { return this; }, lean() { return this; },
    select() { return this; }, skip() { return this; }, limit() { return this; }, sort() { return this; } };
}

function fixture() {
  const actor = id();
  const peer = id();
  const admin = id();
  const agencyId = id();
  const propertyId = id();
  const advertisementId = id();
  const publishedAt = new Date(Date.now() - 60_000);
  const expiresAt = new Date(Date.now() + 3_600_000);
  let state: Record<string, Row[]> = {
    wallets: [], ledger: [], packages: [], users: [
      { _id: actor, role: 'agent', accountStatus: 'active', name: 'Agent', agencyName: 'Agency', agencyAddress: 'Office', avatarUrl: '/avatar.jpg' },
      { _id: peer, role: 'agent', accountStatus: 'active', name: 'Peer', agencyName: 'Agency', agencyAddress: 'Office', avatarUrl: '/avatar.jpg' },
    ],
    agencies: [{ _id: agencyId, name: 'Agency', normalizedName: 'agency', status: 'active' }],
    properties: [{ _id: propertyId, agentId: actor, inventoryStatus: 'available', status: 'published' }],
    ads: [{ _id: advertisementId, propertyId, agentId: actor, status: 'published', approvedAt: publishedAt, publishedAt, expiresAt }],
  };
  let tail = Promise.resolve();
  const notifications = new Map();
  let failLedger = false;
  const connection = {
    startSession: async () => ({
      async withTransaction(work) {
        const prior = tail;
        let release: () => void;
        tail = new Promise((resolve) => { release = () => resolve(); });
        await prior;
        const backup = clone(state);
        try { return await work(); }
        catch (error) { state = backup; throw error; }
        finally { release(); }
      },
      async endSession() {},
    }),
  };

  const model = (bucket: string) => {
    const update = (filter: Row, options: Row = {}, changes: Row) => {
      let row = state[bucket].find((item) => matches(item, filter));
      const matchedCount = row ? 1 : 0;
      if (!row && options.upsert) {
        row = { _id: id(), ...filter, ...changes.$setOnInsert };
        state[bucket].push(row);
      }
      if (row) {
        for (const [path, value] of Object.entries(changes.$set ?? {})) {
          const keys = path.split(".");
          const key = keys.pop();
          const parent = keys.reduce((record, segment) => record[segment], row);
          parent[key] = value;
        }
        for (const [key, amount] of Object.entries(changes.$inc ?? {})) row[key] = (row[key] ?? 0) + amount;
      }
      return { row, matchedCount, upsertedCount: row && !matchedCount ? 1 : 0 };
    };
    return {
      find: (filter = {}) => query(() => state[bucket].filter((row) => matches(row, filter))),
      findOne: (filter) => query(() => state[bucket].find((row) => matches(row, filter))),
      exists: (filter) => query(() => state[bucket].some((row) => matches(row, filter))),
      findOneAndUpdate: (filter, changes, options) => query(() => update(filter, options, changes).row),
      updateOne: (filter, changes, options) => query(() => update(filter, options, changes)),
      create: async (rows) => {
        if (failLedger) throw new Error('Ledger write failed');
        state[bucket].push(...rows);
        return rows;
      },
    };
  };
  const service = new ListingCreditService(connection as never, model('wallets') as never, model('ledger') as never,
    model('packages') as never, model('users') as never, model('agencies') as never,
    model('ads') as never, model('properties') as never, {
      notifyUser: async (recipient, data) => { notifications.set(data.dedupeKey, { recipient: String(recipient), ...data }); },
    } as never);
  const ids = { actor: String(actor), peer: String(peer), admin: String(admin), agency: String(agencyId), advertisement: String(advertisementId) };
  return {
    service, ids, notifications, state: () => state, fail: () => { failLedger = true; },
    assign: (amount: number) => service.adjust('agent', ids.actor, ids.admin, { key: randomUUID(), operation: 'assignment', amount, reason: 'Approved allocation' }),
    configure: (cost: number) => service.setPackage('featured', { cost, active: true }, ids.admin),
    activate: (key = randomUUID(), kind: 'agent' | 'agency' = 'agent', version = 1) => service.activate(kind, ids.actor, {
      advertisementId: ids.advertisement, package: 'featured', packageVersion: version, key,
    }),
  };
}

test('admin assignment, correction and revocation append immutable audit entries and retries reuse a transaction', async () => {
  const { service, ids, notifications } = fixture();
  const payload = { key: randomUUID(), operation: 'assignment' as const, amount: 20, reason: 'Initial allocation' };
  assert.equal((await service.ownHistory('agent', ids.actor, 1)).balance, 0);
  const first = await service.adjust('agent', ids.actor, ids.admin, payload);
  const retry = await service.adjust('agent', ids.actor, ids.admin, payload);
  assert.equal(retry.replayed, true);
  assert.equal(retry.transaction.id, first.transaction.id);
  await assert.rejects(service.adjust('agent', ids.actor, ids.admin, { ...payload, amount: 21 }), /different transaction/);
  await service.adjust('agent', ids.actor, ids.admin, { key: randomUUID(), operation: 'adjustment', amount: -4, reason: 'Correct allocation' });
  await service.adjust('agent', ids.actor, ids.admin, { key: randomUUID(), operation: 'revocation', amount: 3, reason: 'Revoke allocation' });
  await assert.rejects(service.adjust('agent', ids.actor, ids.admin, { key: randomUUID(), operation: 'revocation', amount: 1, reason: '' }), /reason/);
  const history = await service.adminHistory('agent', ids.actor, 1);
  assert.equal(history.balance, 13);
  assert.deepEqual(history.items.map((item) => [item.operation, item.amount, item.balanceBefore, item.balanceAfter]), [
    ['assignment', 20, 0, 20], ['adjustment', -4, 20, 16], ['revocation', -3, 16, 13],
  ]);
  assert.equal(history.items[0].actorId, ids.admin);
  assert.equal(history.items[0].key, payload.key);
  const own = await service.ownHistory('agent', ids.actor, 1);
  assert.equal('actorId' in own.items[0], false);
  assert.equal(notifications.size, 3);
});

test('agency spending requires explicit delegation and does not debit the personal wallet', async () => {
  const { service, ids, activate, assign, configure, notifications } = fixture();
  await assert.rejects(service.ownHistory('agency', ids.actor, 1), /designated/);
  await service.designateManager(ids.agency, ids.actor, ids.admin);
  await assert.rejects(service.ownHistory('agency', ids.peer, 1), /designated/);
  await service.adjust('agency', ids.agency, ids.admin, { key: randomUUID(), operation: 'assignment', amount: 28, reason: 'Agency allocation' });
  await assign(7);
  await configure(6);
  const result = await activate(randomUUID(), 'agency');
  assert.equal(result.transaction.accountId, ids.agency);
  assert.equal(result.transaction.balanceAfter, 22);
  assert.equal((await service.ownHistory('agent', ids.actor, 1)).balance, 7);
  assert.ok([...notifications.values()].every((notice) => notice.recipient === ids.actor));
});

test('activation uses only configured versioned prices and rejects underfunded requests without writing', async () => {
  const { service, ids, activate, assign, configure, state } = fixture();
  assert.ok((await service.packages()).every((option) => !option.active && option.cost === null));
  await assert.rejects(activate(), /unavailable/);
  await configure(15);
  await assign(5);
  await assert.rejects(activate(), (error) => {
    assert.ok(error instanceof ConflictException);
    const response = error.getResponse() as { errors: unknown };
    assert.deepEqual(response.errors, { requiredCredits: 15, availableCredits: 5 });
    return true;
  });
  await configure(17);
  await assert.rejects(activate(), /package changed/);
  assert.equal(state().ads[0].creditPromotion, undefined);
  assert.equal(state().ledger.length, 1);
  assert.equal((await service.ownHistory('agent', ids.actor, 1)).balance, 5);
});

test('expired, moderated, and other agents’ advertisements are rejected', async () => {
  const { service, ids, assign, configure, activate, state } = fixture();
  await configure(4);
  await assign(10);
  await assert.rejects(service.activate('agent', ids.peer, {
    advertisementId: ids.advertisement, package: 'featured', key: randomUUID(), packageVersion: 1,
  }), /No eligible advertisement/);
  state().properties[0].adminHidden = true;
  await assert.rejects(activate(), /no longer eligible/);
  state().properties[0].adminHidden = false;
  state().ads[0].expiresAt = new Date(Date.now() - 60_000);
  await assert.rejects(activate(), /No eligible advertisement/);
  assert.equal((await service.ownHistory('agent', ids.actor, 1)).balance, 10);
});

test('concurrent activations debit once, and lost-response retries return the original transaction', async () => {
  const { service, ids, assign, configure, activate, state, notifications } = fixture();
  await assign(20);
  await configure(3);
  const key = randomUUID();
  const same = await Promise.all([activate(key), activate(key)]);
  assert.equal(same.filter((item) => item.replayed).length, 1);
  assert.equal(same[0].transaction.id, same[1].transaction.id);
  await assert.rejects(activate(), /already has an active promotion/);
  const priorPublication = state().ads[0].publishedAt;
  state().ads[0].publishedAt = new Date(priorPublication.getTime() + 500);
  const next = await Promise.allSettled([activate(), activate()]);
  assert.equal(next.filter((item) => item.status === 'fulfilled').length, 1);
  assert.equal((await service.ownHistory('agent', ids.actor, 1)).balance, 14);
  assert.equal(state().ledger.filter((item) => item.operation === 'activation').length, 2);
  assert.equal(notifications.size, 3);
});

test('a failed final ledger insert rolls back both the balance and the promotion', async () => {
  const { service, ids, assign, configure, activate, state, fail, notifications } = fixture();
  await assign(20);
  await configure(3);
  fail();
  await assert.rejects(activate(), /Ledger write failed/);
  assert.equal((await service.ownHistory('agent', ids.actor, 1)).balance, 20);
  assert.equal(state().ads[0].creditPromotion, undefined);
  assert.equal(state().ledger.length, 1);
  assert.equal(notifications.size, 1);
});

test('eligible upgrade and downgrade directions expose no quote and cannot change the ledger', async () => {
  const directions = [
    ['featured', 'prime', 'upgrade'], ['prime', 'elite', 'upgrade'],
    ['elite', 'prime', 'downgrade'], ['prime', 'featured', 'downgrade'],
  ] as const;
  for (const [current, target, direction] of directions) {
    const { service, ids, assign, state } = fixture();
    await assign(10);
    await service.setPackage(current, { cost: 10, active: true }, ids.admin);
    await service.setPackage(target, { cost: 12, active: true }, ids.admin);
    await service.activate('agent', ids.actor, {
      advertisementId: ids.advertisement, package: current, packageVersion: 1, key: randomUUID(),
    });
    const { promotion, balance } = await service.ownPromotion('agent', ids.actor, ids.advertisement);
    assert.equal(balance, 0);
    assert.equal(promotion.targetPackages[0].direction, direction);
    assert.equal(promotion.creditAdjustment, null);
    assert.equal(promotion.eligibleCreditReturn, null);
    const change = { advertisementId: ids.advertisement, package: target, packageVersion: 1, key: randomUUID() };
    await assert.rejects(service.changePromotion('agent', ids.actor, change), /approved credit policy/);
    await assert.rejects(service.changePromotion('agent', ids.actor, change), /approved credit policy/);
    await assert.rejects(service.changePromotion('agent', ids.peer, change), /Advertisement not found/);
    assert.equal(state().ledger.length, 2);
    assert.equal(state().ads[0].creditPromotion.package, current);
  }
});

test('expired and suspended promotions cannot be changed or produce a credit return', async () => {
  const { service, ids, assign, configure, activate, state } = fixture();
  await assign(20);
  await configure(5);
  await service.setPackage('elite', { cost: 10, active: true }, ids.admin);
  await activate();
  await service.setPackage('featured', { cost: 5, active: false }, ids.admin);
  const change = { advertisementId: ids.advertisement, package: 'elite' as const, packageVersion: 1, key: randomUUID() };
  await assert.rejects(service.changePromotion('agent', ids.actor, change), /eligible active promotion/);
  await service.setPackage('featured', { cost: 5, active: true }, ids.admin);
  state().ads[0].creditPromotion.expiresAt = new Date(Date.now() - 30_000);
  await assert.rejects(service.changePromotion('agent', ids.actor, change), /eligible active promotion/);
  const inspection = await service.adminPromotion(ids.advertisement);
  assert.equal(inspection.promotion.eligibleCreditReturn, null);
  assert.equal(inspection.promotion.canRevoke, false);
  assert.equal((await service.ownHistory('agent', ids.actor, 1)).balance, 15);
});

test('confirmed administrative revocation keeps balances unchanged and appends one linked audit event', async () => {
  const { service, ids, assign, configure, activate, state, notifications } = fixture();
  await assign(20);
  await configure(3);
  const activation = await activate();
  const payload = {
    activationId: activation.transaction.id, key: randomUUID(),
    reason: 'Policy breach', acknowledgeNoCreditReturn: true as const,
  };
  await assert.rejects(service.revokePromotion(ids.advertisement, ids.admin, { ...payload, reason: ' ' }), /reason and confirmation/);
  const results = await Promise.all([
    service.revokePromotion(ids.advertisement, ids.admin, payload),
    service.revokePromotion(ids.advertisement, ids.admin, payload),
  ]);
  assert.equal(results.filter((result) => result.replayed).length, 1);
  assert.equal(results[0].transaction.id, results[1].transaction.id);
  assert.equal(results[0].transaction.originalTransactionId, activation.transaction.id);
  assert.equal(results[0].transaction.amount, 0);
  assert.equal(results[0].transaction.balanceBefore, 17);
  assert.equal(results[0].transaction.balanceAfter, 17);
  assert.equal(state().ads[0].creditPromotion.status, 'revoked');
  assert.equal(state().ads[0].creditPromotion.revokedBy.toHexString(), ids.admin);
  assert.equal((await service.adminPromotion(ids.advertisement)).promotion.revocationTransactionId, results[0].transaction.id);
  await assert.rejects(service.revokePromotion(ids.advertisement, ids.admin, { ...payload, key: randomUUID() }), /already been revoked/);
  await assert.rejects(activate(), /prior activation/);
  assert.equal(state().ledger.length, 3);
  assert.equal(notifications.size, 3);
});

test('revocation rejects stale activation IDs and rolls back status when the audit insert fails', async () => {
  const { service, ids, assign, configure, activate, state, fail } = fixture();
  await assign(20);
  await configure(3);
  const activation = await activate();
  const payload = { activationId: String(id()), key: randomUUID(), reason: 'Review', acknowledgeNoCreditReturn: true as const };
  await assert.rejects(service.revokePromotion(ids.advertisement, ids.admin, payload), /changed/);
  fail();
  await assert.rejects(service.revokePromotion(ids.advertisement, ids.admin, { ...payload, activationId: activation.transaction.id }), /Ledger write failed/);
  assert.equal(state().ads[0].creditPromotion.revokedAt, undefined);
  assert.equal(state().ledger.length, 2);
  assert.equal((await service.ownHistory('agent', ids.actor, 1)).balance, 17);
});

test('account credits are authenticated and admin writes are role-restricted with unique indexes', () => {
  for (const [controller, role] of [[ListingCreditController, 'agent'], [AdminListingCreditController, 'admin']] as const) {
    assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, controller), [JwtAuthGuard, RolesGuard]);
    assert.deepEqual(Reflect.getMetadata(ROLES_KEY, controller), [role]);
  }
  assert.ok(CreditTransactionSchema.indexes().some(([key, options]) => key.actorId && key.key && options.unique));
  assert.ok(CreditWalletSchema.indexes().some(([key, options]) => key.kind && key.accountId && options.unique));
  assert.ok(ListingPackageSettingsSchema.indexes().some(([key, options]) => key.package && options.unique));
  assert.equal(CreditTransactionSchema.path('balanceAfter').options.immutable, true);
});

test('HTTP blocks unauthorized credit changes and disallows client-supplied prices', async (t) => {
  const { service, ids } = fixture();
  @Module({
    controllers: [ListingCreditController, AdminListingCreditController],
    providers: [{ provide: ListingCreditService, useValue: service }],
  })
  class CreditTestModule {}
  const secret = randomUUID();
  const jwt = new JwtService({ secret });
  passport.use('jwt', new Strategy(
    { jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: secret },
    (payload, done) => done(null, payload),
  ));
  t.after(() => { passport.unuse('jwt'); });
  const app = await NestFactory.create(CreditTestModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  await app.listen(0, '127.0.0.1');
  const base = (await app.getUrl()) + '/api/v1';
  const headers = (id: string, role: string) => ({
    'content-type': 'application/json',
    authorization: 'Bearer ' + jwt.sign({ id, role, profileComplete: true }),
  });
  const endpoint = base + '/admin/promotion-credits/accounts/agent/' + ids.actor;
  const payload = JSON.stringify({ key: randomUUID(), operation: 'assignment', amount: 8, reason: 'Admin allocation' });
  assert.equal((await fetch(endpoint, { method: 'POST', body: payload, headers: headers(ids.actor, 'agent') })).status, 403);
  assert.equal((await fetch(endpoint, { method: 'POST', body: payload, headers: headers(ids.admin, 'admin') })).status, 201);
  const own = await fetch(base + '/promotion-credits/agent', { headers: headers(ids.actor, 'agent') });
  assert.equal((await own.json()).balance, 8);
  const invalid = await fetch(base + '/promotion-credits/agent/activate', {
    method: 'POST', headers: headers(ids.actor, 'agent'),
    body: JSON.stringify({ key: randomUUID(), advertisementId: ids.advertisement, package: 'featured', packageVersion: 1, cost: 0 }),
  });
  assert.equal(invalid.status, 400);
});
