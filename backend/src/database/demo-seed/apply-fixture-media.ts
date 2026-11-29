import 'reflect-metadata';
import 'dotenv/config';
import mongoose = require('mongoose');
import { isAbsolute, relative, resolve } from 'node:path';
import { buildMedia, mediaOwnership, publishMedia } from './demo-media';
import { buildRows, recordOwnership } from './demo-seed';
import { demoModels, DemoRow, Fields } from './demo-records';
import { demoNamespace, DemoSeedError, manifestName } from './demo-target';

const approvedDatabase = 'pak_real_estate';
const confirmation = '--confirm-current-database=' + approvedDatabase;

type Ownership = ReturnType<typeof recordOwnership> & { media?: ReturnType<typeof mediaOwnership> };

function configuredDatabaseName(uri: string) {
  const match = uri.match(/\/([^/?]+)(?:\?|$)/);
  return match?.[1] ?? '';
}

function configuredPublicDirectory() {
  const configured = process.env.PROPERTY_IMAGE_STORAGE_DIR?.trim();
  const directory = configured
    ? isAbsolute(configured) ? resolve(configured) : resolve(process.cwd(), configured)
    : resolve(process.cwd(), 'uploads', 'property-images');
  const uploadRoot = resolve(process.cwd(), 'uploads');
  if (relative(uploadRoot, directory).startsWith('..')) {
    throw new DemoSeedError('PROPERTY_IMAGE_STORAGE_DIR must be inside backend/uploads for this fixture update.');
  }
  return directory;
}

function isAllowedEnvironment() {
  return process.env.NODE_ENV === 'development' &&
    !['RAILWAY_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME', 'VERCEL_ENV']
      .some(key => process.env[key]?.trim().toLowerCase() === 'production');
}

function targetRows(rows: DemoRow[]) {
  return rows.filter(item =>
    item.kind === 'properties' ||
    item.kind === 'agencies' ||
    item.kind === 'projects' ||
    (item.kind === 'accounts' && Boolean(item.fields.avatarUrl)));
}

function requiredMedia(item: DemoRow, media: Awaited<ReturnType<typeof buildMedia>>) {
  const ownership = mediaOwnership(item.fields, media.values());
  if (!ownership.length || ownership.some(image => image.private)) {
    throw new DemoSeedError('Fixture media selection is incomplete for ' + item.kind + '/' + item.key + '.');
  }
  const selected = [...media.values()].filter(image => ownership.some(entry => entry.filename === image.filename));
  if (selected.length !== ownership.length) throw new DemoSeedError('Fixture media bytes are missing.');
  return { ownership, selected };
}

function ownerMatches(item: DemoRow, owner: Ownership | undefined) {
  const expected = recordOwnership(item);
  return owner && owner.namespace === demoNamespace &&
    owner.kind === expected.kind && owner.key === expected.key && owner.recordId === expected.recordId;
}

function mediaUpdate(item: DemoRow) {
  if (item.kind === 'properties') {
    return { images: item.fields.images, imageMetadata: item.fields.imageMetadata, updatedAt: new Date() };
  }
  if (item.kind === 'accounts') return { avatarUrl: item.fields.avatarUrl, updatedAt: new Date() };
  if (item.kind === 'agencies') {
    return {
      logoUrl: item.fields.logoUrl,
      coverImageUrl: item.fields.coverImageUrl,
      galleryUrls: item.fields.galleryUrls,
      updatedAt: new Date(),
    };
  }
  if (item.kind === 'projects') return { coverImage: item.fields.coverImage, updatedAt: new Date() };
  throw new DemoSeedError('Unsupported fixture media target.');
}

export async function applyFixtureMedia(env: NodeJS.ProcessEnv, args: string[]) {
  if (!isAllowedEnvironment()) throw new DemoSeedError('Run only from the local development environment.');
  if (args.length !== 1 || args[0] !== confirmation) throw new DemoSeedError('Pass ' + confirmation + '.');
  const uri = env.MONGODB_URI?.trim();
  if (!uri || configuredDatabaseName(uri) !== approvedDatabase) {
    throw new DemoSeedError('The configured local application database is not the approved database.');
  }
  const connection = mongoose.createConnection(uri, { autoIndex: false, autoCreate: false, bufferCommands: false, serverSelectionTimeoutMS: 5000 });
  try {
    await connection.asPromise();
    if (connection.name !== approvedDatabase) throw new DemoSeedError('The connected database name does not match the approved database.');
    const media = await buildMedia();
    const rows = targetRows(buildRows(media, new Date(), 'offline-hash', 'offline-admin-hash'));
    const models = demoModels(connection);
    const ids = rows.map(item => recordOwnership(item)._id);
    const owners = await connection.db!.collection<Ownership>(manifestName).find({ _id: { $in: ids } }).toArray();
    const ownerMap = new Map(owners.map(owner => [owner._id, owner]));
    if (owners.length !== rows.length) throw new DemoSeedError('Every target must have a Phase 6 ownership manifest entry.');
    for (const item of rows) {
      const owner = ownerMap.get(recordOwnership(item)._id);
      if (!ownerMatches(item, owner)) throw new DemoSeedError('Ownership mismatch for ' + item.kind + '/' + item.key + '.');
      const document = await connection.db!.collection<Fields>(models[item.kind].collection.name)
        .findOne({ _id: item.fields._id }, { projection: { _id: 1 } });
      if (!document) throw new DemoSeedError('Fixture record is missing for ' + item.kind + '/' + item.key + '.');
      requiredMedia(item, media);
    }
    const selected = rows.flatMap(item => requiredMedia(item, media).selected);
    const byFilename = new Map(selected.map(image => [image.filename, image]));
    await publishMedia(byFilename.values(), { publicDirectory: configuredPublicDirectory() });
    await connection.transaction(async session => {
      for (const item of rows) {
        const result = await connection.db!.collection<Fields>(models[item.kind].collection.name)
          .updateOne({ _id: item.fields._id }, { $set: mediaUpdate(item) }, { session });
        if (result.matchedCount !== 1) throw new DemoSeedError('Fixture record changed before the media update.');
        const ownership = requiredMedia(item, media).ownership;
        const resultManifest = await connection.db!.collection<Ownership>(manifestName).updateOne(
          { _id: recordOwnership(item)._id }, { $set: { media: ownership } }, { session });
        if (resultManifest.matchedCount !== 1) throw new DemoSeedError('Fixture ownership changed before the media update.');
      }
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    const counts = rows.reduce((summary, item) => ({ ...summary, [item.kind]: (summary[item.kind] ?? 0) + 1 }), {} as Record<string, number>);
    console.log(JSON.stringify({ database: connection.name, filesPublished: byFilename.size, recordsUpdated: counts }));
  } finally {
    await connection.close();
  }
}

if (require.main === module) {
  applyFixtureMedia(process.env, process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof DemoSeedError ? error.message : 'Fixture media update failed.');
    process.exitCode = 1;
  });
}
