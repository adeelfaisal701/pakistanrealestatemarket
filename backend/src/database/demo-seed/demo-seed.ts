import 'reflect-metadata';
import * as bcrypt from 'bcrypt';
import mongoose = require('mongoose');
import { buildMedia, mediaOwnership, MediaOwnership, persistMedia } from './demo-media';
import { DemoKind, DemoRow, demoModels, Fields, validateRows } from './demo-records';
import { accountRows, agencyRows, projectRows } from './demo-seed-data';
import { hoursBefore, listingRows } from './demo-listings';
import { buyerNoticeRows, careRows, creditRows, verificationRows } from './demo-workflows';
import { assertLocalReplicaSet, demoDatabase, demoNamespace, DemoSeedError, manifestName, resolveDemoTarget } from './demo-target';

export function buildRows(media: Awaited<ReturnType<typeof buildMedia>>, now: Date, accountHash: string, adminHash: string) {
  const opened = hoursBefore(now, 24 * 30);
  const rows = [
    ...accountRows(media, accountHash, adminHash, opened),
    ...agencyRows(media, opened),
    ...projectRows(media, opened),
    ...listingRows(media, now),
    ...verificationRows(media, now),
    ...creditRows(now),
    ...careRows(now),
    ...buyerNoticeRows(now),
  ];
  return [...rows.filter(item => item.kind !== 'notifications'), ...rows.filter(item => item.kind === 'notifications')];
}

type Ownership = { _id: string; namespace: string; kind: DemoKind; key: string; recordId: string; media?: MediaOwnership[] };
export function recordOwnership(item: DemoRow): Ownership {
  const recordId = String(item.fields._id);
  return { _id: demoNamespace + ':' + item.kind + ':' + recordId, namespace: demoNamespace, kind: item.kind, key: item.key, recordId };
}

export function checkRecord(item: DemoRow, owner: Ownership | null, existing: Fields | null, collision: Fields | null) {
  const expected = recordOwnership(item);
  if (collision && String(collision._id) !== expected.recordId) {
    throw new DemoSeedError('An unrelated fixture key already exists for ' + item.kind + '/' + item.key + '.');
  }
  if (!owner && !existing) return 'create';
  if (!owner || !existing || Object.keys(expected).some(key => owner[key] !== expected[key])) {
    throw new DemoSeedError('Ownership is incomplete or mismatched for ' + item.kind + '/' + item.key + '. Review the local dataset before retrying.');
  }
  return 'unchanged';
}

export async function preflight(connection: mongoose.Connection, models: ReturnType<typeof demoModels>) {
  const collections = await connection.db!.listCollections({ type: 'collection' }, { nameOnly: true }).toArray();
  const names = new Set(collections.map(collection => collection.name));
  const missing = [manifestName, ...Object.values(models).map(model => model.collection.name)].filter(name => !names.has(name));
  if (missing.length) {
    throw new DemoSeedError('Required local collections have not been provisioned: ' + missing.join(', ') + '.');
  }
  for (const model of Object.values(models)) {
    const required = model.schema.indexes().filter(([, options]) => options.unique);
    if (!required.length) continue;
    const actual = await connection.db!.collection(model.collection.name).listIndexes().toArray();
    for (const [key] of required) {
      if (!actual.some(index => index.unique === true && !index.partialFilterExpression &&
          JSON.stringify(index.key) === JSON.stringify(key))) {
        throw new DemoSeedError('A required unique index is missing from ' + model.collection.name + '.');
      }
    }
  }
}

export async function planDemoRows(connection: mongoose.Connection, models: ReturnType<typeof demoModels>, rows: DemoRow[], session?: mongoose.mongo.ClientSession) {
  const pending: DemoRow[] = [];
  const db = connection.db!;
  const ownership = rows.map(recordOwnership);
  const manifest = await db.collection<Ownership>(manifestName).find({ _id: { $in: ownership.map(item => item._id) } }, { session }).toArray();
  const owners = new Map(manifest.map(item => [item._id, item]));
  for (const kind of new Set(rows.map(item => item.kind))) {
    const group = rows.filter(item => item.kind === kind);
    const collection = db.collection<Fields>(models[kind].collection.name);
    const options = { session, projection: { _id: 1 } };
    const existing = new Map((await collection.find({ _id: { $in: group.map(item => item.fields._id) } }, options).toArray())
      .map(item => [String(item._id), item]));
    const identities = group.filter(item => item.match).map(item => ({ ...item.match, _id: { $ne: item.fields._id } }));
    if (identities.length && await collection.findOne({ $or: identities }, options)) {
      throw new DemoSeedError('An unrelated fixture key already exists in ' + kind + '.');
    }
    for (const item of group) {
      const owner = recordOwnership(item);
      if (checkRecord(item, owners.get(owner._id) ?? null, existing.get(owner.recordId) ?? null, null) === 'create') pending.push(item);
    }
  }
  if (pending.length !== 0 && pending.length !== rows.length) {
    throw new DemoSeedError('The demo dataset is incomplete. Review the seed manifest before retrying.');
  }
  return pending;
}

export async function insertDemoRows(connection: mongoose.Connection, models: ReturnType<typeof demoModels>, pending: DemoRow[], session: mongoose.mongo.ClientSession, media: Awaited<ReturnType<typeof buildMedia>>) {
  const db = connection.db!;
  for (const kind of new Set(pending.map(item => item.kind))) {
    const group = pending.filter(item => item.kind === kind);
    await db.collection(models[kind].collection.name).insertMany(group.map(item => item.fields), { session });
    const ownership = group.map(item => {
      const assets = mediaOwnership(item.fields, media.values());
      return { ...recordOwnership(item), ...(assets.length ? { media: assets } : {}) };
    });
    await db.collection<Ownership>(manifestName).insertMany(ownership, { session });
  }
  return new Set(pending.map(item => String(item.fields._id)));
}

export function summarize(rows: DemoRow[], created = new Set<string>()) {
  const groups = new Map<DemoKind, { created: number; updated: number; unchanged: number }>();
  for (const item of rows) {
    const counts = groups.get(item.kind) ?? { created: 0, updated: 0, unchanged: 0 };
    counts[created.has(String(item.fields._id)) ? 'created' : 'unchanged']++;
    groups.set(item.kind, counts);
  }
  return Object.fromEntries(groups);
}

export async function executeDemoSeed(env: NodeJS.ProcessEnv, args: string[]) {
  const target = resolveDemoTarget(env, args);
  const media = await buildMedia();
  const [accountHash, adminHash] = await Promise.all([bcrypt.hash(target.password, 10), bcrypt.hash(target.password, 12)]);
  const connection = mongoose.createConnection(target.uri, {
    autoIndex: false, autoCreate: false, bufferCommands: false,
    serverSelectionTimeoutMS: 5000, appName: 'GharSafarPhase6Demo',
  });
  try {
    await connection.asPromise();
    if (connection.name !== demoDatabase) throw new DemoSeedError('Connected database name does not match the approved local name.');
    assertLocalReplicaSet(await connection.db!.admin().command({ hello: 1 }), target.host);
    const models = demoModels(connection);
    const rows = await validateRows(buildRows(media, new Date(), accountHash, adminHash), models);
    await preflight(connection, models);
    const planned = await planDemoRows(connection, models, rows);
    if (planned.length) {
      const referenced = new Set(mediaOwnership(planned.map(item => item.fields), media.values()).map(image => image.filename));
      await persistMedia([...media.values()].filter(image => referenced.has(image.filename)));
    }
    const created = await connection.transaction(async session => {
      const pending = await planDemoRows(connection, models, rows, session);
      return insertDemoRows(connection, models, pending, session, media);
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });

    console.table(summarize(rows, created));
  } finally {
    await connection.close();
  }
}

if (require.main === module) {
  executeDemoSeed(process.env, process.argv.slice(2)).catch((error: unknown) => {
    // Driver and filesystem errors can carry secrets, host details or paths.
    console.error(error instanceof DemoSeedError ? error.message : 'Demo seed failed. The seed database transaction did not report success. Check the dedicated local setup.');
    process.exitCode = 1;
  });
}
