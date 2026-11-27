import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Module,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { NestFactory, Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Types } from 'mongoose';
import * as passport from 'passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { RegisterDto } from '../src/modules/auth/dto/register.dto';
import { ActiveTechnicianGuard } from '../src/modules/maintenance/active-technician.guard';
import { AdminMaintenanceController } from '../src/modules/maintenance/admin-maintenance.controller';
import { AdminTechniciansController } from '../src/modules/maintenance/admin-technicians.controller';
import { CustomerMaintenanceController } from '../src/modules/maintenance/customer-maintenance.controller';
import { MaintenanceService } from '../src/modules/maintenance/maintenance.service';
import { MaintenanceModule } from '../src/modules/maintenance/maintenance.module';
import { TechnicianJobsController } from '../src/modules/maintenance/technician-jobs.controller';
import { TechnicianManagementService } from '../src/modules/maintenance/technician-management.service';
import {
  AssignmentStatus,
  MaintenanceStatus,
  QuotationStatus,
  TechnicianAvailability,
  canTransition,
} from '../src/modules/maintenance/maintenance.constants';
import { UserAccountStatus, UserRole } from '../src/modules/users/schemas/user.schema';

const CARE_OPS_REQUEST_ID = '6afc06e05fdf9d27910a64cb';

test('Care Operations creates a linked technician and returns it on the exact roster URL', async (t) => {
  assert.ok(Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, MaintenanceModule).includes(AdminTechniciansController));
  const users: Doc[] = [];
  const profiles: Doc[] = [];
  const requests = { find: () => query([]), aggregate: () => query([]) };
  const technicianService = new TechnicianManagementService(
    {
      create: async (profile: Doc) => profiles.push(profile),
      findOne: (filter: Doc) => query(profiles.find((profile) => matches(profile, filter))),
      find: (filter: Doc) => query(profiles.filter((profile) => matches(profile, filter))),
      countDocuments: (filter: Doc) => query(profiles.filter((profile) => matches(profile, filter)).length),
    } as any,
    {
      create: async (fields: Doc) => {
        const user = { ...fields, _id: new Types.ObjectId() };
        users.push(user);
        return user;
      },
      findOne: (filter: Doc) => query(users.find((user) => matches(user, filter))),
      find: (filter: Doc) => query(users.filter((user) =>
        user.role === filter.role && filter._id.$in.some((id: Types.ObjectId) => id.equals(user._id)),
      )),
    } as any,
    requests as any,
    { create: async () => undefined } as any,
  );
  @Module({
    controllers: [AdminTechniciansController],
    providers: [{ provide: TechnicianManagementService, useValue: technicianService }],
  })
  class RosterTestModule {}

  const secret = new Types.ObjectId().toHexString();
  const jwt = new JwtService({ secret });
  passport.use('jwt', new Strategy({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), secretOrKey: secret },
    (payload, done) => done(null, payload),
  ));
  t.after(() => { passport.unuse('jwt'); });
  const app = await NestFactory.create(RosterTestModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new TransformInterceptor());
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const endpoint = `${base}/api/v1/care-ops/technicians`;
  const filters = '?page=1&limit=25&category=all&state=all&availability=all';
  const id = new Types.ObjectId().toHexString();
  const authorization = `Bearer ${jwt.sign({ id, role: UserRole.ADMIN })}`;
  const headers = { authorization };

  assert.equal((await fetch(endpoint + filters)).status, 401);
  assert.equal((await fetch(endpoint + filters, {
    headers: { authorization: `Bearer ${jwt.sign({ id, role: UserRole.TECHNICIAN })}` },
  })).status, 403);
  const empty = await fetch(endpoint + filters, { headers });
  assert.equal(empty.status, 200);
  assert.deepEqual((await empty.json()).data, { items: [], total: 0, page: 1, limit: 25, totalPages: 0 });

  const create = (url = endpoint) => fetch(url, {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Roster Fixture', email: 'roster@example.test', phone: '03001234567',
      password: new Types.ObjectId().toHexString(), categories: ['plumbing'],
    }),
  });
  const created = await create();
  assert.equal(created.status, 201);
  const createdId = (await created.json()).data.id;
  assert.equal(users[0].role, UserRole.TECHNICIAN);
  assert.equal(String(users[0]._id), createdId);
  assert.equal(String(profiles[0].userId), createdId);
  assert.equal((await create()).status, 409);
  assert.equal(users.length, 1);
  assert.equal(profiles.length, 1);

  const roster = await fetch(endpoint + filters, { headers });
  assert.equal(roster.status, 200);
  const response = await roster.json();
  assert.equal(response.success, true);
  assert.deepEqual(response.data, {
    items: [{
      id: createdId, name: 'Roster Fixture', email: 'roster@example.test', phone: '03001234567',
      accountStatus: 'active', categories: ['plumbing'], categoryLabels: ['Plumbing'],
      skills: [], serviceAreas: [], city: 'Lahore', availability: 'available',
      isActive: true, activeJobs: 0, createdAt: null,
    }],
    total: 1, page: 1, limit: 25, totalPages: 1,
  });
  for (const path of [
    '/api/v1/admin/maintenance/technicians' + filters,
    '/api/v1/care-ops/technicians?page=1&limit=25&category=plumbing&state=active&availability=available',
  ]) {
    const listing = await fetch(base + path, { headers });
    assert.equal(listing.status, 200);
    assert.deepEqual(await listing.json(), response);
  }
  const filtered = await fetch(`${endpoint}?state=inactive`, { headers });
  assert.equal((await filtered.json()).data.total, 0);
  assert.equal((await fetch(`${endpoint}?availability=invalid`, { headers })).status, 400);
  const profile = await fetch(`${endpoint}/${createdId}`, { headers });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).data.id, createdId);
  for (let attempt = 0; attempt < 18; attempt += 1) {
    assert.equal((await create()).status, 409);
  }
  assert.equal((await create(`${base}/api/v1/admin/maintenance/technicians`)).status, 429);
});

// ─────────────────────────── helpers ───────────────────────────

type Doc = Record<string, any>;

function getPath(doc: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((value, key) => {
    if (Array.isArray(value)) return value.map((item) => (item as Doc)?.[key]);
    return (value as Doc | undefined)?.[key];
  }, doc);
}

function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') return (expected as Doc[]).some((sub) => matches(doc, sub));
    const actual = getPath(doc, key);
    if (Array.isArray(actual)) return actual.some((item) => String(item) === String(expected));
    if (expected === null) return actual == null;
    return String(actual) === String(expected);
  });
}

function setPath(doc: Doc, path: string, value: unknown) {
  const keys = path.split('.');
  let target = doc;
  for (const key of keys.slice(0, -1)) {
    target[key] = { ...(target[key] ?? {}) };
    target = target[key];
  }
  target[keys[keys.length - 1]] = value;
}

function query<T>(value: T) {
  const result: Record<string, unknown> = {
    select: () => result,
    sort: () => result,
    skip: () => result,
    limit: () => result,
    lean: () => result,
    exec: async () => value,
  };
  return result;
}

function createHarness(initial: Doc) {
  const store: Doc = { revision: 0, images: [], assignments: [], timeline: [], workNotes: [], payments: [], complaints: [], ...initial };
  const filters: Doc[] = [];
  const notifications: Array<{ userId?: string; admins?: boolean; type: string }> = [];
  const activity: Doc[] = [];
  let forceConflict = false;
  const technicianId = new Types.ObjectId();
  const technicianState = {
    user: { _id: technicianId, role: UserRole.TECHNICIAN, accountStatus: UserAccountStatus.ACTIVE, name: 'Tech One', phone: '03001112222', email: 't@example.test', avatarUrl: '/avatars/tech-one.jpg' } as Doc | null,
    profile: { userId: technicianId, isActive: true, availability: TechnicianAvailability.AVAILABLE, categories: ['plumbing'], skills: ['Leak repair'], serviceAreas: ['Bahria Town'], city: 'Lahore' } as Doc | null,
  };

  const requestModel = {
    findOne: (filter: Doc) => {
      filters.push(filter);
      return query(matches(store, filter) ? { ...store } : null);
    },
    findById: (id: unknown) => query(String(id) === String(store._id) ? { ...store } : null),
    findOneAndUpdate: (filter: Doc, update: Doc) => {
      filters.push(filter);
      if (forceConflict || !matches(store, filter)) return query(null);
      for (const [path, value] of Object.entries(update.$set ?? {})) setPath(store, path, value);
      for (const [path, value] of Object.entries(update.$push ?? {})) {
        const items = (value as Doc)?.$each ?? [value];
        store[path] = [...(store[path] ?? []), ...items];
      }
      for (const [path, value] of Object.entries(update.$inc ?? {})) store[path] = (store[path] ?? 0) + (value as number);
      return query({ ...store });
    },
  };
  const userModel = {
    findOne: (filter: Doc) => {
      if (technicianState.user && String(filter._id) === String(technicianId)) return query(technicianState.user);
      return query(null);
    },
    find: () => query(technicianState.user ? [technicianState.user] : []),
  };
  const profileModel = {
    findOne: () => query(technicianState.profile),
  };
  const activityModel = { create: async (doc: Doc) => { activity.push(doc); return doc; } };
  const notificationsService = {
    notifyUser: async (userId: unknown, input: { type: string }) => { notifications.push({ userId: String(userId), type: input.type }); },
    notifyAdmins: async (input: { type: string }) => { notifications.push({ admins: true, type: input.type }); },
  };
  const imageStorage = { read: async () => ({ buffer: Buffer.from('x'), contentType: 'image/jpeg' }), save: async () => ({}), discard: async () => undefined };

  const service = new MaintenanceService(
    requestModel as never,
    profileModel as never,
    userModel as never,
    activityModel as never,
    notificationsService as never,
    imageStorage as never,
  );
  return {
    service,
    store,
    filters,
    notifications,
    activity,
    technicianId,
    technicianState,
    setConflict: (value: boolean) => { forceConflict = value; },
  };
}

function baseRequest(overrides: Doc = {}): Doc {
  return {
    _id: new Types.ObjectId(),
    reference: 'GS-MR-261112-ABCDE',
    customerId: new Types.ObjectId(),
    contact: { name: 'Customer', phone: '03009998888', email: 'c@example.test' },
    title: 'Kitchen sink leaking',
    description: 'Water is leaking under the kitchen sink since morning.',
    category: 'plumbing',
    propertyType: 'house',
    address: { line: 'House 12, Street 4', area: 'Bahria Town', city: 'Lahore' },
    preferredTimeSlot: 'morning',
    status: MaintenanceStatus.UNDER_REVIEW,
    technicianId: null,
    hasOpenComplaint: false,
    ...overrides,
  };
}

function approvedRequest(overrides: Doc = {}): Doc {
  return baseRequest({ quotation: { status: QuotationStatus.APPROVED, total: 5000, version: 1 }, ...overrides });
}

function assignedTo(technicianId: Types.ObjectId, status: AssignmentStatus = AssignmentStatus.OFFER_PENDING): Doc {
  return {
    _id: new Types.ObjectId(),
    technicianId,
    assignedBy: new Types.ObjectId(),
    assignedAt: new Date(),
    notes: 'Bring spare P-trap',
    status,
  };
}

function future(hours = 24) {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

// ─────────────────────────── workflow map ───────────────────────────

test('workflow allows the documented happy-path transitions', () => {
  assert.equal(canTransition('admin', MaintenanceStatus.PENDING, MaintenanceStatus.UNDER_REVIEW), true);
  assert.equal(canTransition('system', MaintenanceStatus.UNDER_REVIEW, MaintenanceStatus.ASSIGNED), true);
  assert.equal(canTransition('system', MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE, MaintenanceStatus.ACCEPTED), true);
  assert.equal(canTransition('system', MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE, MaintenanceStatus.REJECTED), true);
  assert.equal(canTransition('system', MaintenanceStatus.REJECTED, MaintenanceStatus.RESCHEDULING), true);
  assert.equal(canTransition('system', MaintenanceStatus.RESCHEDULING, MaintenanceStatus.ASSIGNED), true);
  assert.equal(canTransition('technician', MaintenanceStatus.ACCEPTED, MaintenanceStatus.ON_THE_WAY), true);
  assert.equal(canTransition('technician', MaintenanceStatus.ON_THE_WAY, MaintenanceStatus.IN_PROGRESS), true);
  assert.equal(canTransition('customer', MaintenanceStatus.AWAITING_CUSTOMER_CONFIRMATION, MaintenanceStatus.COMPLETED), true);
  assert.equal(canTransition('customer', MaintenanceStatus.AWAITING_CUSTOMER_CONFIRMATION, MaintenanceStatus.DISPUTED), true);
});

test('workflow rejects invalid and privilege-escalating transitions', () => {
  assert.equal(canTransition('admin', MaintenanceStatus.PENDING, MaintenanceStatus.COMPLETED), false);
  assert.equal(canTransition('admin', MaintenanceStatus.UNDER_REVIEW, MaintenanceStatus.ASSIGNED), false, 'assignment only via assign endpoint');
  assert.equal(canTransition('admin', MaintenanceStatus.CANCELLED, MaintenanceStatus.UNDER_REVIEW), false);
  assert.equal(canTransition('technician', MaintenanceStatus.ACCEPTED, MaintenanceStatus.IN_PROGRESS), false);
  assert.equal(canTransition('technician', MaintenanceStatus.IN_PROGRESS, MaintenanceStatus.COMPLETED), false);
  assert.equal(canTransition('technician', MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE, MaintenanceStatus.ASSIGNED), false);
  assert.equal(canTransition('customer', MaintenanceStatus.IN_PROGRESS, MaintenanceStatus.CANCELLED), false);
  assert.equal(canTransition('customer', MaintenanceStatus.PENDING, MaintenanceStatus.COMPLETED), false);
  assert.equal(canTransition('admin', MaintenanceStatus.DISPUTED, MaintenanceStatus.COMPLETED), true, 'admin may resolve disputes');
});

// ─────────────────────────── role-based access ───────────────────────────

function rolesFor(target: object, method?: string): string[] | undefined {
  const handler = method ? (target as any).prototype[method] : undefined;
  return new Reflector().getAllAndOverride<string[]>(ROLES_KEY, [handler, target].filter(Boolean) as never);
}

function guardContext(user: Doc, controller: object, method: string) {
  return {
    getHandler: () => (controller as any).prototype[method],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as never;
}

test('controllers declare role restrictions for admin, technician and customer APIs', () => {
  assert.deepEqual(rolesFor(AdminMaintenanceController), [UserRole.ADMIN]);
  assert.deepEqual(rolesFor(TechnicianJobsController), [UserRole.TECHNICIAN]);
  assert.deepEqual(rolesFor(CustomerMaintenanceController, 'create'), [UserRole.BUYER]);
  assert.deepEqual(rolesFor(CustomerMaintenanceController, 'getImage'), [UserRole.BUYER, UserRole.TECHNICIAN, UserRole.ADMIN]);
});

test('RolesGuard blocks technicians from admin maintenance APIs and buyers from technician APIs', () => {
  const guard = new RolesGuard(new Reflector());
  assert.throws(
    () => guard.canActivate(guardContext({ id: 'x', role: UserRole.TECHNICIAN }, AdminMaintenanceController, 'assign')),
    ForbiddenException,
  );
  assert.throws(
    () => guard.canActivate(guardContext({ id: 'x', role: UserRole.BUYER }, TechnicianJobsController, 'accept')),
    ForbiddenException,
  );
  assert.throws(
    () => guard.canActivate(guardContext({ id: 'x', role: UserRole.TECHNICIAN }, CustomerMaintenanceController, 'create')),
    ForbiddenException,
  );
  assert.equal(
    guard.canActivate(guardContext({ id: 'x', role: UserRole.ADMIN }, AdminMaintenanceController, 'assign')),
    true,
  );
});

test('ActiveTechnicianGuard rejects deactivated technician profiles and non-technicians', async () => {
  const ctx = (user: Doc) => ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as never;
  const inactive = new ActiveTechnicianGuard({ findOne: () => query({ isActive: false }) } as never);
  await assert.rejects(inactive.canActivate(ctx({ id: String(new Types.ObjectId()), role: UserRole.TECHNICIAN })), ForbiddenException);
  const active = new ActiveTechnicianGuard({ findOne: () => query({ isActive: true }) } as never);
  assert.equal(await active.canActivate(ctx({ id: String(new Types.ObjectId()), role: UserRole.TECHNICIAN })), true);
  await assert.rejects(active.canActivate(ctx({ id: String(new Types.ObjectId()), role: UserRole.AGENT })), ForbiddenException);
});

test('public registration cannot self-assign the technician role', async () => {
  const dto = plainToInstance(RegisterDto, {
    name: 'Someone', email: 's@example.test', phone: '03001234567', password: 'Password123', role: 'technician',
  });
  const errors = await validate(dto);
  assert.ok(errors.some((error) => error.property === 'role'));
});

// ─────────────────────────── customer ownership ───────────────────────────

test('customer lookups are scoped to the authenticated owner and return 404 for others', async () => {
  const h = createHarness(baseRequest());
  const stranger = String(new Types.ObjectId());
  await assert.rejects(h.service.getCustomerRequest(stranger, String(h.store._id)), NotFoundException);
  assert.equal(String(h.filters[0].customerId), stranger);
  const view = await h.service.getCustomerRequest(String(h.store.customerId), String(h.store._id));
  assert.equal(view.reference, h.store.reference);
});

test('customer view hides internal notes, dispatch notes and technician identity before acceptance', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE }));
  h.store.technicianId = h.technicianId;
  h.store.assignments = [assignedTo(h.technicianId)];
  h.store.timeline = [
    { _id: new Types.ObjectId(), event: 'technician_assigned', actorRole: 'admin', internal: true, note: 'secret dispatch note', at: new Date() },
    { _id: new Types.ObjectId(), event: 'status_changed', actorRole: 'admin', internal: false, at: new Date() },
  ];
  h.store.workNotes = [{ _id: new Types.ObjectId(), note: 'internal admin', authorRole: 'admin', internal: true, createdAt: new Date() }];
  const view = await h.service.getCustomerRequest(String(h.store.customerId), String(h.store._id));
  const serialized = JSON.stringify(view);
  assert.equal(view.technician, null);
  assert.equal(view.technicianPending, true);
  assert.equal(serialized.includes('secret dispatch note'), false);
  assert.equal(serialized.includes('Bring spare P-trap'), false);
  assert.equal(serialized.includes('internal admin'), false);
  assert.equal('assignments' in view, false);
});

test('customers cannot cancel once work is under way', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.IN_PROGRESS }));
  await assert.rejects(
    h.service.cancelByCustomer(String(h.store.customerId), String(h.store._id), 'changed my mind'),
    BadRequestException,
  );
});

// ─────────────────────────── technician restrictions ───────────────────────────

test('technicians cannot act on jobs that are not assigned to them', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE }));
  h.store.technicianId = h.technicianId;
  h.store.assignments = [assignedTo(h.technicianId)];
  const other = String(new Types.ObjectId());
  await assert.rejects(h.service.acceptJob(other, String(h.store._id)), NotFoundException);
  await assert.rejects(h.service.getTechnicianJob(other, String(h.store._id)), NotFoundException);
  assert.equal(h.store.status, MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE);
});

test('technician sees area only before acceptance and full address/contact after accepting', async () => {
  const h = createHarness(approvedRequest({ status: MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE }));
  h.store.technicianId = h.technicianId;
  h.store.assignments = [assignedTo(h.technicianId)];
  const before = await h.service.getTechnicianJob(String(h.technicianId), String(h.store._id)) as Doc;
  assert.equal(before.address, null);
  assert.equal(before.contact, null);
  assert.equal(before.area, 'Bahria Town');

  const after = await h.service.acceptJob(String(h.technicianId), String(h.store._id)) as Doc;
  assert.equal(h.store.status, MaintenanceStatus.ACCEPTED);
  assert.equal(h.store.assignments[0].status, AssignmentStatus.ACCEPTED);
  assert.equal(after.address.line, 'House 12, Street 4');
  assert.equal(after.contact.phone, '03009998888');
  assert.ok(h.notifications.some((item) => item.userId === String(h.store.customerId) && item.type === 'maintenance.technician_accepted'));
  assert.ok(h.notifications.some((item) => item.admins && item.type === 'maintenance.technician_accepted'));

  const customerView = await h.service.getCustomerRequest(String(h.store.customerId), String(h.store._id)) as Doc;
  assert.equal(customerView.technician.name, 'Tech One');
  assert.equal(customerView.technician.avatarUrl, '/avatars/tech-one.jpg');
  assert.deepEqual(customerView.technician.skills, ['Leak repair']);
  assert.equal(customerView.technician.verified, true);
});

test('an accepted offer cannot be accepted twice or claimed by another technician', async () => {
  const h = createHarness(approvedRequest({ status: MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE }));
  h.store.technicianId = h.technicianId;
  h.store.assignments = [assignedTo(h.technicianId)];
  const requestId = String(h.store._id);

  await h.service.acceptJob(String(h.technicianId), requestId);
  await assert.rejects(
    h.service.acceptJob(String(h.technicianId), requestId),
    /not awaiting your acceptance/,
  );
  await assert.rejects(
    h.service.acceptJob(String(new Types.ObjectId()), requestId),
    NotFoundException,
  );
  assert.equal(h.store.assignments.filter((assignment: Doc) => assignment.status === AssignmentStatus.ACCEPTED).length, 1);
});

test('a technician cannot accept an offer after the quotation is revised and needs approval again', async () => {
  const h = createHarness(baseRequest({
    status: MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE,
    quotation: { status: QuotationStatus.SENT, total: 6000, version: 2 },
  }));
  h.store.technicianId = h.technicianId;
  h.store.assignments = [assignedTo(h.technicianId)];

  await assert.rejects(
    h.service.acceptJob(String(h.technicianId), String(h.store._id)),
    /approve the current quotation/,
  );
  assert.equal(h.store.status, MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE);
  assert.equal(h.store.assignments[0].status, AssignmentStatus.OFFER_PENDING);
});

test('technician rejection records the reason, releases the job and alerts admins', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE }));
  h.store.technicianId = h.technicianId;
  h.store.assignments = [assignedTo(h.technicianId)];
  const view = await h.service.rejectJob(String(h.technicianId), String(h.store._id), 'Already booked that day') as Doc;
  assert.equal(h.store.status, MaintenanceStatus.REJECTED);
  assert.equal(h.store.technicianId, null);
  assert.equal(h.store.assignments[0].status, AssignmentStatus.REJECTED);
  assert.equal(h.store.assignments[0].rejectionReason, 'Already booked that day');
  assert.equal(view.isCurrent, false);
  assert.equal('contact' in view, false, 'released technician loses contact access');
  assert.ok(h.notifications.some((item) => item.admins && item.type === 'maintenance.technician_rejected'));
});

test('technician cannot skip workflow steps', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.ACCEPTED }));
  h.store.technicianId = h.technicianId;
  h.store.assignments = [assignedTo(h.technicianId, AssignmentStatus.ACCEPTED)];
  await assert.rejects(
    h.service.technicianUpdateStatus(String(h.technicianId), String(h.store._id), { status: MaintenanceStatus.IN_PROGRESS }),
    BadRequestException,
  );
  await h.service.technicianUpdateStatus(String(h.technicianId), String(h.store._id), { status: MaintenanceStatus.ON_THE_WAY });
  assert.equal(h.store.status, MaintenanceStatus.ON_THE_WAY);
});

test('technician cannot start work while a quotation awaits customer approval', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.ON_THE_WAY }));
  h.store.technicianId = h.technicianId;
  h.store.assignments = [assignedTo(h.technicianId, AssignmentStatus.ACCEPTED)];
  h.store.quotation = { status: QuotationStatus.SENT, total: 5000, version: 1 };
  await assert.rejects(
    h.service.technicianUpdateStatus(String(h.technicianId), String(h.store._id), { status: MaintenanceStatus.IN_PROGRESS }),
    /awaiting customer approval/,
  );
});

// ─────────────────────────── admin assignment ───────────────────────────

test('admin cannot send an offer before review or quotation approval, or to an ineligible technician', async () => {
  const pending = createHarness(approvedRequest({ status: MaintenanceStatus.PENDING }));
  await assert.rejects(
    pending.service.assignTechnician(String(new Types.ObjectId()), String(pending.store._id), {
      technicianId: String(pending.technicianId), scheduledVisitAt: future(),
    }),
    /Move it under review first/,
  );

  const noApproval = createHarness(baseRequest());
  await assert.rejects(
    noApproval.service.assignTechnician(String(new Types.ObjectId()), String(noApproval.store._id), {
      technicianId: String(noApproval.technicianId), scheduledVisitAt: future(),
    }),
    /approve the quotation/,
  );

  const inactive = createHarness(approvedRequest());
  inactive.technicianState.profile!.isActive = false;
  await assert.rejects(
    inactive.service.assignTechnician(String(new Types.ObjectId()), String(inactive.store._id), {
      technicianId: String(inactive.technicianId), scheduledVisitAt: future(),
    }),
    /not active/,
  );

  const wrongSkill = createHarness(approvedRequest({ category: 'electrical' }));
  await assert.rejects(
    wrongSkill.service.assignTechnician(String(new Types.ObjectId()), String(wrongSkill.store._id), {
      technicianId: String(wrongSkill.technicianId), scheduledVisitAt: future(),
    }),
    /not registered for Electrical/,
  );

  const wrongArea = createHarness(approvedRequest({ address: { line: 'House 12', area: 'DHA', city: 'Lahore' } }));
  await assert.rejects(
    wrongArea.service.assignTechnician(String(new Types.ObjectId()), String(wrongArea.store._id), {
      technicianId: String(wrongArea.technicianId), scheduledVisitAt: future(),
    }),
    /does not cover the request service area/,
  );
});

test('admin job offer walks Under Review → Assigned → Awaiting Acceptance and audits it', async () => {
  const h = createHarness(approvedRequest({ _id: new Types.ObjectId(CARE_OPS_REQUEST_ID) }));
  const adminId = String(new Types.ObjectId());
  const assigned = await h.service.assignTechnician(adminId, CARE_OPS_REQUEST_ID, {
    technicianId: String(h.technicianId), scheduledVisitAt: future(), notes: 'Gate code 4411',
  }) as Doc;
  assert.equal(h.store.status, MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE);
  assert.equal(String(h.store.technicianId), String(h.technicianId));
  assert.equal(h.store.assignments.length, 1);
  assert.equal(assigned.id, CARE_OPS_REQUEST_ID);
  assert.equal(assigned.technician.id, String(h.technicianId));
  assert.equal(assigned.assignments[0].technician.id, String(h.technicianId));
  const refreshed = await h.service.getAdminRequest(CARE_OPS_REQUEST_ID) as Doc;
  assert.equal(refreshed.status, MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE);
  assert.equal(refreshed.technician.id, String(h.technicianId));
  assert.equal(refreshed.offerStatus, 'offer_pending');
  const statuses = h.store.timeline.filter((event: Doc) => event.toStatus).map((event: Doc) => event.toStatus);
  assert.deepEqual(statuses, [MaintenanceStatus.ASSIGNED, MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE]);
  assert.equal(h.store.assignments[0].status, AssignmentStatus.OFFER_PENDING);
  assert.equal(h.activity[0].actionType, 'maintenance.offer_sent');
  assert.ok(h.notifications.some((item) => item.userId === String(h.technicianId) && item.type === 'maintenance.job_offer'));
  assert.equal(h.notifications.some((item) => item.userId === String(h.store.customerId)), false, 'customer is not notified before acceptance');
});

test('admin reassignment requires a reason and withdraws the previous technician', async () => {
  const previous = new Types.ObjectId();
  const h = createHarness(approvedRequest({ status: MaintenanceStatus.ACCEPTED }));
  h.store.technicianId = previous;
  h.store.assignments = [assignedTo(previous, AssignmentStatus.ACCEPTED)];
  const adminId = String(new Types.ObjectId());
  await assert.rejects(
    h.service.assignTechnician(adminId, String(h.store._id), { technicianId: String(h.technicianId), scheduledVisitAt: future() }),
    /reason is required/,
  );
  await h.service.assignTechnician(adminId, String(h.store._id), {
    technicianId: String(h.technicianId), scheduledVisitAt: future(), reason: 'Previous technician fell ill',
  });
  assert.equal(h.store.assignments[0].status, AssignmentStatus.CANCELLED);
  assert.equal(h.store.assignments[1].status, AssignmentStatus.OFFER_PENDING);
  assert.equal(h.store.status, MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE);
  assert.ok(h.store.timeline.some((event: Doc) => event.toStatus === MaintenanceStatus.RESCHEDULING));
  assert.equal(h.activity[0].actionType, 'maintenance.offer_reassigned');
  assert.ok(h.notifications.some((item) => item.userId === String(previous) && item.type === 'maintenance.job_offer_cancelled'));
});

test('admin reassignment after a rejection goes through Rescheduling', async () => {
  const h = createHarness(approvedRequest({ status: MaintenanceStatus.REJECTED }));
  h.store.assignments = [{ ...assignedTo(new Types.ObjectId(), AssignmentStatus.REJECTED), rejectionReason: 'busy' }];
  await h.service.assignTechnician(String(new Types.ObjectId()), String(h.store._id), {
    technicianId: String(h.technicianId), scheduledVisitAt: future(),
  });
  const statuses = h.store.timeline.filter((event: Doc) => event.toStatus).map((event: Doc) => event.toStatus);
  assert.deepEqual(statuses, [
    MaintenanceStatus.RESCHEDULING,
    MaintenanceStatus.ASSIGNED,
    MaintenanceStatus.AWAITING_TECHNICIAN_ACCEPTANCE,
  ]);
});

test('admin status endpoint rejects invalid transitions and requires reasons', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.PENDING }));
  const adminId = String(new Types.ObjectId());
  await assert.rejects(
    h.service.adminUpdateStatus(adminId, String(h.store._id), { status: MaintenanceStatus.COMPLETED, reason: 'x' }),
    /Invalid transition/,
  );
  await assert.rejects(
    h.service.adminUpdateStatus(adminId, String(h.store._id), { status: MaintenanceStatus.CANCELLED }),
    /reason is required/,
  );
  await h.service.adminUpdateStatus(adminId, String(h.store._id), { status: MaintenanceStatus.UNDER_REVIEW });
  assert.equal(h.store.status, MaintenanceStatus.UNDER_REVIEW);
});

test('concurrent modification is detected through the revision check', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.PENDING }));
  h.setConflict(true);
  await assert.rejects(
    h.service.adminUpdateStatus(String(new Types.ObjectId()), String(h.store._id), { status: MaintenanceStatus.UNDER_REVIEW }),
    ConflictException,
  );
});

// ─────────────────────────── quotations ───────────────────────────

test('quotation total is computed server-side and customer approval is required', async () => {
  const h = createHarness(baseRequest());
  const adminId = String(new Types.ObjectId());
  await h.service.upsertQuotation(adminId, String(h.store._id), {
    inspectionCharge: 500, laborCharge: 2000, materialCharge: 1500.5,
    additionalCharges: [{ label: 'Night visit', amount: 300 }], send: true,
  });
  assert.equal(h.store.quotation.total, 4300.5);
  assert.equal(h.store.quotation.status, QuotationStatus.SENT);
  assert.ok(h.notifications.some((item) => item.userId === String(h.store.customerId) && item.type === 'maintenance.quotation_sent'));

  const stranger = String(new Types.ObjectId());
  await assert.rejects(
    h.service.respondToQuotation(stranger, String(h.store._id), { decision: 'approve' }),
    NotFoundException,
  );
  await h.service.respondToQuotation(String(h.store.customerId), String(h.store._id), { decision: 'approve' });
  assert.equal(h.store.quotation.status, QuotationStatus.APPROVED);
  await assert.rejects(
    h.service.respondToQuotation(String(h.store.customerId), String(h.store._id), { decision: 'reject' }),
    /no quotation awaiting/,
  );
});

test('revising an approved quotation requires a reason and resets approval', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.ACCEPTED }));
  h.store.quotation = { status: QuotationStatus.APPROVED, total: 1000, version: 1 };
  const adminId = String(new Types.ObjectId());
  const payload = { inspectionCharge: 0, laborCharge: 1500, materialCharge: 0, send: true };
  await assert.rejects(h.service.upsertQuotation(adminId, String(h.store._id), payload), /revision reason/);
  await h.service.upsertQuotation(adminId, String(h.store._id), { ...payload, revisionReason: 'Extra pipe replacement' });
  assert.equal(h.store.quotation.version, 2);
  assert.equal(h.store.quotation.status, QuotationStatus.SENT);
});

test('payments can only be recorded against an approved quotation and never above its total', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.COMPLETED }));
  const adminId = String(new Types.ObjectId());
  h.store.quotation = { status: QuotationStatus.SENT, total: 1000, version: 1 };
  await assert.rejects(h.service.recordPayment(adminId, String(h.store._id), { amount: 500, method: 'cash' }), /approved quotation/);
  h.store.quotation.status = QuotationStatus.APPROVED;
  await h.service.recordPayment(adminId, String(h.store._id), { amount: 600, method: 'cash' });
  assert.equal(h.store.paymentStatus, 'partially_paid');
  await assert.rejects(h.service.recordPayment(adminId, String(h.store._id), { amount: 500, method: 'cash' }), /exceeds/);
  await h.service.recordPayment(adminId, String(h.store._id), { amount: 400, method: 'bank_transfer' });
  assert.equal(h.store.paymentStatus, 'paid');
});

// ─────────────────────────── completion verification ───────────────────────────

test('technician completion needs a full checklist and after photos; only the customer finalises', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.IN_PROGRESS }));
  h.store.technicianId = h.technicianId;
  h.store.assignments = [assignedTo(h.technicianId, AssignmentStatus.ACCEPTED)];
  const tech = String(h.technicianId);
  const id = String(h.store._id);

  await assert.rejects(
    h.service.submitCompletion(tech, id, { checklist: [{ label: 'Tested', done: false }] }),
    /checklist/,
  );
  await assert.rejects(
    h.service.submitCompletion(tech, id, { checklist: [{ label: 'Tested', done: true }] }),
    /after-work photo/,
  );
  h.store.images = [{ _id: new Types.ObjectId(), kind: 'after', filename: 'a.jpg' }];
  await h.service.submitCompletion(tech, id, { checklist: [{ label: 'Tested', done: true }], summary: 'Replaced trap' });
  assert.equal(h.store.status, MaintenanceStatus.AWAITING_CUSTOMER_CONFIRMATION);
  assert.notEqual(h.store.status, MaintenanceStatus.COMPLETED, 'technician cannot finalise');

  await assert.rejects(h.service.confirmCompletion(String(new Types.ObjectId()), id), NotFoundException);
  await h.service.confirmCompletion(String(h.store.customerId), id);
  assert.equal(h.store.status, MaintenanceStatus.COMPLETED);
  assert.equal(h.store.assignments[0].status, AssignmentStatus.COMPLETED);
  assert.ok(h.store.completedAt instanceof Date);

  await h.service.submitFeedback(String(h.store.customerId), id, { rating: 5, comment: 'Great' });
  assert.equal(h.store.feedback.rating, 5);
  await assert.rejects(h.service.submitFeedback(String(h.store.customerId), id, { rating: 4 }), ConflictException);
});

test('customer cannot confirm completion before the technician submits it', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.IN_PROGRESS }));
  await assert.rejects(
    h.service.confirmCompletion(String(h.store.customerId), String(h.store._id)),
    /not awaiting your confirmation/,
  );
});

test('a complaint during confirmation disputes the job and alerts admins', async () => {
  const h = createHarness(baseRequest({ status: MaintenanceStatus.AWAITING_CUSTOMER_CONFIRMATION }));
  await h.service.raiseComplaint(String(h.store.customerId), String(h.store._id), {
    subject: 'Still leaking', description: 'The sink still leaks after the visit.',
  });
  assert.equal(h.store.status, MaintenanceStatus.DISPUTED);
  assert.equal(h.store.hasOpenComplaint, true);
  assert.ok(h.notifications.some((item) => item.admins && item.type === 'maintenance.complaint_raised'));
});

// ─────────────────────────── image access ───────────────────────────

test('maintenance images are only served to the owner, current technician or admin', async () => {
  const imageId = new Types.ObjectId();
  const h = createHarness(baseRequest({ status: MaintenanceStatus.ACCEPTED }));
  h.store.technicianId = h.technicianId;
  h.store.images = [{ _id: imageId, kind: 'problem', filename: 'f.jpg' }];
  const id = String(h.store._id);
  await assert.rejects(
    h.service.readImage({ id: String(new Types.ObjectId()), role: UserRole.BUYER }, id, String(imageId)),
    NotFoundException,
  );
  await assert.rejects(
    h.service.readImage({ id: String(new Types.ObjectId()), role: UserRole.TECHNICIAN }, id, String(imageId)),
    NotFoundException,
  );
  await assert.rejects(
    h.service.readImage({ id: String(new Types.ObjectId()), role: UserRole.AGENT }, id, String(imageId)),
    NotFoundException,
  );
  assert.ok(await h.service.readImage({ id: String(h.store.customerId), role: UserRole.BUYER }, id, String(imageId)));
  assert.ok(await h.service.readImage({ id: String(h.technicianId), role: UserRole.TECHNICIAN }, id, String(imageId)));
  assert.ok(await h.service.readImage({ id: 'admin', role: UserRole.ADMIN }, id, String(imageId)));
});
