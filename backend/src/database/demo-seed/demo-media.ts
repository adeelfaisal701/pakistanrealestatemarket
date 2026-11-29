import { mkdir, lstat, readFile, writeFile, link, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { demoUuid, hash } from './demo-records';
import { DemoSeedError } from './demo-target';
import { listingCoverMediaKey, listings } from './demo-seed-data';

const sharp = require('sharp');
const workspace = resolve(__dirname, '../../../..');
export const demoMediaRoot = join(workspace, 'backend', 'uploads', 'ghar-safar-phase6-test');

const assets = join(workspace, 'backend', 'src', 'database', 'demo-seed', 'assets');

const publicSources = {
  houses: 'houses.webp',
  plots: 'plots.webp',
  apartments: 'apartments.webp',
  shops: 'shops.webp',
  commercial: 'commercial.webp',
  plaza: 'plaza.webp',
} as const;
export type PublicSource = keyof typeof publicSources;

export type DemoMedia = {
  filename: string;
  contentType: 'image/png';
  size: number;
  checksum: string;
  url?: string;
  bytes: Buffer;
  private: boolean;
};

export type MediaOwnership = Pick<DemoMedia, 'filename' | 'checksum' | 'private'>;

export function mediaOwnership(fields: unknown, images: Iterable<DemoMedia>): MediaOwnership[] {
  const references = new Set<string>();
  function collect(value: unknown) {
    if (typeof value === 'string') references.add(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && Object.getPrototypeOf(value) === Object.prototype) Object.values(value).forEach(collect);
  }
  collect(fields);
  return [...images]
    .filter(image => references.has(image.url ?? image.filename))
    .map(({ filename, checksum, private: isPrivate }) => ({ filename, checksum, private: isPrivate }));
}

// A caller must supply a complete inventory of surviving references, including
// non-seed records, and hashes of regular files in the managed directories.
export function removableMedia(
  owned: readonly MediaOwnership[],
  survivingFilenames: ReadonlySet<string> | undefined,
  verifiedFiles: ReadonlyMap<string, string>,
): MediaOwnership[] {
  if (!survivingFilenames) return [];
  const candidates = new Map<string, MediaOwnership>();
  for (const image of owned) {
    const key = (image.private ? 'private/' : 'public/') + image.filename;
    if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.png$/.test(image.filename) &&
      !survivingFilenames.has(image.filename) && verifiedFiles.get(key) === image.checksum) {
      candidates.set(key, image);
    }
  }
  return [...candidates.values()];
}

export async function buildMedia() {
  const images = new Map<string, DemoMedia>();
  const sources = JSON.parse(await readFile(join(assets, 'manifest.json'), 'utf8')) as Record<string, string>;
  async function loadPhoto(key: string): Promise<Buffer> {
    const filename = sources[key];
    if (!filename || filename !== key + '.webp') throw new DemoSeedError('Missing or invalid fixture asset: ' + key);
    return sharp(await readFile(join(assets, filename)), { failOn: 'warning' })
      .resize({ width: 1200, height: 800, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  }
  function add(key: string, bytes: Buffer, isPrivate = false) {
    const filename = demoUuid((isPrivate ? 'private-media-v2:' : 'photo-media-v2:') + key) + '.png';
    const image: DemoMedia = {
      filename, bytes, contentType: 'image/png', size: bytes.length, checksum: hash(bytes), private: isPrivate,
      ...(!isPrivate ? { url: '/api/v1/properties/images/' + filename } : {}),
    };
    images.set(key, image);
    return image;
  }
  for (const [key, filename] of Object.entries(publicSources)) {
    add(key, await loadPhoto(filename.slice(0, -5)));
  }
  for (const listing of listings) {
    const sourceKey = 'listing-cover-' + listing.key + (listing.coverVariant ? '-' + listing.coverVariant : '');
    add(listingCoverMediaKey(listing), await loadPhoto(sourceKey));
    if (listing.gallery) {
      const key = 'listing-gallery-' + listing.key;
      add(key, await loadPhoto(key));
    }
  }
  add('project-canal', images.get('apartments')!.bytes);
  add('project-avenue', images.get('plaza')!.bytes);
  for (const key of [...Array.from({ length: 6 }, (_, index) => 'avatar-' + index), ...Array.from({ length: 3 }, (_, index) => ['logo-' + index, 'cover-' + index, 'agency-gallery-' + index]).flat()]) {
    add(key, await loadPhoto(key));
  }
  // Synthetic, visibly labelled evidence, never an ID scan or a public URL.
  const evidence = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480">' +
    '<rect width="800" height="480" fill="#edf3f4"/><rect x="40" y="40" width="720" height="400" fill="#fff" stroke="#315d74" stroke-width="4"/>' +
    '<text x="80" y="142" font-size="36" font-family="sans-serif" fill="#183247">VERIFICATION ATTACHMENT</text>' +
    '<text x="80" y="218" font-size="24" font-family="sans-serif" fill="#183247">Brokerage affiliation</text>' +
    '<text x="80" y="270" font-size="24" font-family="sans-serif" fill="#183247">No identity or licensing data</text></svg>';
  add('evidence', await sharp(Buffer.from(evidence)).png().toBuffer(), true);
  const correctedEvidence = evidence.replace('Brokerage affiliation', 'Revised office contact');
  add('evidence-revised', await sharp(Buffer.from(correctedEvidence)).png().toBuffer(), true);
  return images;
}

async function ensureDirectory(parent: string, child: string) {
  const directory = join(parent, child);
  try {
    await mkdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  const stat = await lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new DemoSeedError('A demo media directory is unsafe.');
  return directory;
}

export async function persistMedia(images: Iterable<DemoMedia>) {
  const uploads = await ensureDirectory(join(workspace, 'backend'), 'uploads');
  const root = await ensureDirectory(uploads, 'ghar-safar-phase6-test');
  const publicDirectory = await ensureDirectory(root, 'property-images');
  const privateDirectory = await ensureDirectory(await ensureDirectory(root, 'maintenance-private'), 'verification');
  return publishMedia(images, { publicDirectory, privateDirectory });
}

export async function publishMedia(images: Iterable<DemoMedia>, directories: {
  publicDirectory: string;
  privateDirectory?: string;
}) {
  const publicDirectory = await ensureDirectory(resolve(directories.publicDirectory, '..'),
    directories.publicDirectory.split(/[\\/]/).pop()!);
  const privateDirectory = directories.privateDirectory
    ? await ensureDirectory(resolve(directories.privateDirectory, '..'), directories.privateDirectory.split(/[\\/]/).pop()!)
    : undefined;
  for (const image of images) {
    if (image.private && !privateDirectory) throw new DemoSeedError('A private media directory is required.');
    const directory = image.private ? privateDirectory! : publicDirectory;
    const destination = join(directory, image.filename);
    const verify = async () => {
      const stat = await lstat(destination);
      if (!stat.isFile() || stat.isSymbolicLink() || hash(await readFile(destination)) !== image.checksum) {
        throw new DemoSeedError('An existing media fixture differs from the bundled fixture. No file was overwritten.');
      }
    };
    try {
      await verify();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const temporary = join(directory, '.' + randomUUID() + '.tmp');
      await writeFile(temporary, image.bytes, { flag: 'wx', mode: 0o600 });
      try {
        // Link a complete file without replacing an existing fixture.
        await link(temporary, destination);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        await verify();
      } finally {
        await unlink(temporary);
      }
    }
  }
}
