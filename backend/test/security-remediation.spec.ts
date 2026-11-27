import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { HttpException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Types } from 'mongoose';
import express = require('express');
import { AuthService } from '../src/modules/auth/auth.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import {
  AUTH_RATE_LIMITS,
  AuthRateLimitService,
} from '../src/modules/auth/auth-rate-limit.service';
import { AuthRateLimitGuard } from '../src/modules/auth/auth-rate-limit.guard';
import { PublicReportsController } from '../src/modules/admin/public-reports.controller';
import { createApiSecurityMiddleware } from '../src/common/middleware/api-security.middleware';
import { safeRequestPath } from '../src/common/http/safe-request-metadata';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { BuyerService } from '../src/modules/buyer/buyer.service';

test('logout increments the server-side session version without returning a token', async () => {
  const revoked: string[] = [];
  const service = new AuthService(
    { revokeSessions: async (id: string) => revoked.push(id) } as never,
    { sign: () => 'unused' } as never,
    { get: () => undefined } as never,
  );

  assert.deepEqual(await service.logout('user-1'), { revoked: true });
  assert.deepEqual(revoked, ['user-1']);
});


test('JWT validation accepts only the current session version and active account', async () => {
  const user = {
    email: 'buyer@example.test',
    role: 'buyer',
    accountStatus: 'active',
    sessionVersion: 4,
  };
  const strategy = new JwtStrategy(
    { getOrThrow: () => 'test-only-secret' } as never,
    { findById: async () => user } as never,
  );

  await strategy.validate({ sub: 'user-1', email: user.email, role: 'buyer', sv: 4 });
  await assert.rejects(
    strategy.validate({ sub: 'user-1', email: user.email, role: 'buyer', sv: 3 }),
    (error: unknown) => error instanceof UnauthorizedException,
  );
  await assert.rejects(
    strategy.validate({ sub: 'user-1', email: user.email, role: 'buyer' }),
    (error: unknown) => error instanceof UnauthorizedException,
  );
  user.accountStatus = 'suspended';
  await assert.rejects(
    strategy.validate({ sub: 'user-1', email: user.email, role: 'buyer', sv: 4 }),
    (error: unknown) => error instanceof UnauthorizedException,
  );
});

function sharedRateLimitModel() {
  const rows = new Map<string, { count: number; expiresAt: Date }>();
  return {
    updateOne(filter: Record<string, any>) {
      return { exec: async () => {
        const row = rows.get(filter._id);
        if (row && row.expiresAt > filter.expiresAt.$gt && row.count < filter.count.$lt) {
          row.count += 1;
          return { modifiedCount: 1 };
        }
        return { modifiedCount: 0 };
      } };
    },
    exists(filter: Record<string, any>) {
      const row = rows.get(filter._id);
      return Promise.resolve(Boolean(
        row && row.expiresAt > filter.expiresAt.$gt && row.count >= filter.count.$gte,
      ));
    },
    deleteOne(filter: Record<string, any>) {
      return { exec: async () => {
        const row = rows.get(filter._id);
        if (row && (!filter.expiresAt || row.expiresAt <= filter.expiresAt.$lte)) rows.delete(filter._id);
        return { deletedCount: 1 };
      } };
    },
    async create(input: { _id: string; key: string; count: number; expiresAt: Date }) {
      if (rows.has(input._id)) throw Object.assign(new Error('duplicate'), { code: 11000 });
      rows.set(input._id, { count: input.count, expiresAt: input.expiresAt });
    },
  };
}

test('shared rate limits apply across backend service instances', async () => {
  const model = sharedRateLimitModel();
  const first = new AuthRateLimitService(model as never);
  const second = new AuthRateLimitService(model as never);
  for (let index = 0; index < AUTH_RATE_LIMITS['admin-login'].perIp; index += 1) {
    await (index % 2 ? second : first).consume(
      'admin-login',
      '203.0.113.20',
      `admin-${index}@example.test`,
    );
  }
  await assert.rejects(
    second.consume('admin-login', '203.0.113.20', 'other@example.test'),
    (error: unknown) => error instanceof HttpException && error.getStatus() === 429,
  );
});

test('report limits are shared while independent legitimate reporters remain usable', async () => {
  const model = sharedRateLimitModel();
  const first = new AuthRateLimitService(model as never);
  const second = new AuthRateLimitService(model as never);
  for (let index = 0; index < AUTH_RATE_LIMITS.report.perAccount; index += 1) {
    await (index % 2 ? second : first).consume(
      'report',
      `203.0.113.${index + 1}`,
      'reporter@example.test',
      `property-${index}`,
    );
  }
  await assert.rejects(
    second.consume('report', '203.0.113.90', 'reporter@example.test', 'property-other'),
    (error: unknown) => error instanceof HttpException && error.getStatus() === 429,
  );
  await second.consume(
    'report',
    '203.0.113.91',
    'legitimate@example.test',
    'property-legitimate',
  );
});

test('rate limiting fails closed when the shared store fails', async () => {
  const service = new AuthRateLimitService({
    updateOne: () => ({ exec: async () => { throw new Error('store unavailable'); } }),
  } as never);
  await assert.rejects(
    service.consume('login', '203.0.113.40', 'buyer@example.test'),
    /store unavailable/,
  );
});

test('proxy headers are ignored by default and honored only for an explicit hop', async () => {
  async function observedIp(trustedHops: number): Promise<string> {
    const app = express();
    app.set('trust proxy', trustedHops);
    app.get('/ip', (request, response) => response.json({ ip: request.ip }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('No test address');
      const response = await fetch(`http://127.0.0.1:${address.port}/ip`, {
        headers: { 'X-Forwarded-For': '198.51.100.77' },
      });
      return (await response.json() as { ip: string }).ip;
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => error ? reject(error) : resolve()),
      );
    }
  }

  assert.notEqual(await observedIp(0), '198.51.100.77');
  assert.equal(await observedIp(1), '198.51.100.77');
});

test('public report submission installs distributed rate limiting', () => {
  const handler = PublicReportsController.prototype.createReport;
  const guards = Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[];
  assert.ok(guards.includes(AuthRateLimitGuard));
});

test('API middleware sets defensive headers and private no-store defaults', () => {
  const headers = new Map<string, string>();
  createApiSecurityMiddleware(true)(
    { headers: {} } as never,
    { setHeader: (name: string, value: string) => headers.set(name, value) } as never,
    () => undefined,
  );
  assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(headers.get('Cache-Control'), 'no-store');
  assert.equal(headers.get('Strict-Transport-Security'), 'max-age=31536000');
  assert.match(headers.get('Content-Security-Policy') ?? '', /default-src 'none'/);
  assert.ok(headers.get('X-Request-Id'));
});

test('error responses and safe request metadata omit sensitive query strings', () => {
  assert.equal(safeRequestPath({ path: '/api/v1/auth/login' } as never), '/api/v1/auth/login');
  const body: Record<string, unknown> = {};
  const response = {
    setHeader: () => undefined,
    status: () => ({ json: (value: Record<string, unknown>) => Object.assign(body, value) }),
  };
  const request = {
    method: 'GET',
    path: '/api/v1/shared-location',
    url: '/api/v1/shared-location?token=secret&password=hidden',
    headers: {},
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => response, getRequest: () => request }),
  };
  new HttpExceptionFilter().catch(new HttpException('Denied', 403), host as never);
  assert.equal(body.path, '/api/v1/shared-location');
  assert.ok(!JSON.stringify(body).includes('secret'));
  assert.ok(!JSON.stringify(body).includes('hidden'));
});

test('sessionVersion is hidden by default in the user schema', async () => {
  const { UserSchema } = await import('../src/modules/users/schemas/user.schema');
  assert.equal(UserSchema.path('sessionVersion').options.select, false);
  assert.equal(UserSchema.path('sessionVersion').options.default, 0);
  assert.ok(Types.ObjectId.isValid(new Types.ObjectId()));
});

test('buyer notification reads and mutations remain scoped to the authenticated buyer', async () => {
  const buyerA = new Types.ObjectId().toHexString();
  const buyerB = new Types.ObjectId().toHexString();
  const notificationA = new Types.ObjectId().toHexString();
  const notificationB = new Types.ObjectId().toHexString();
  const filters: Record<string, unknown>[] = [];
  const query = (value: unknown) => ({
    sort: () => query(value),
    limit: () => query(value),
    lean: () => query(value),
    exec: async () => value,
  });
  const notificationModel = {
    find: (filter: Record<string, unknown>) => {
      filters.push(filter);
      return query([{ _id: notificationA, buyerId: buyerA, type: 'price_changed', title: 'Price changed', message: 'Public price change', occurredAt: new Date(), readAt: null }]);
    },
    countDocuments: (filter: Record<string, unknown>) => {
      filters.push(filter);
      return { exec: async () => 1 };
    },
    findOneAndUpdate: (filter: Record<string, unknown>) => {
      filters.push(filter);
      return { exec: async () => filter._id === notificationA ? { _id: notificationA, readAt: new Date() } : null };
    },
    updateMany: (filter: Record<string, unknown>) => {
      filters.push(filter);
      return { exec: async () => ({ modifiedCount: 1 }) };
    },
  };
  const service = new BuyerService(
    {} as never, {} as never, {} as never, {} as never, {} as never,
    notificationModel as never, {} as never, {} as never, {} as never, {} as never,
  );

  const feed = await service.getNotifications(buyerA);
  assert.equal(feed.items.length, 1);
  assert.equal(feed.items[0].id, notificationA);
  assert.ok(filters.slice(0, 3).every((filter) => String(filter.buyerId) === buyerA));

  await assert.rejects(
    service.markNotificationRead(buyerA, notificationB),
    NotFoundException,
  );
  assert.equal(String(filters.at(-1)?.buyerId), buyerA);

  await service.markAllNotificationsRead(buyerA);
  const readAllFilter = filters.at(-1)!;
  assert.equal(String(readAllFilter.buyerId), buyerA);
  assert.equal(readAllFilter.readAt, null);
  assert.notEqual(String(readAllFilter.buyerId), buyerB);
});
