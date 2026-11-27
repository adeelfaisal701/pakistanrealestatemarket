const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { QueryClient, QueryObserver } = require('@tanstack/react-query');

const root = join(__dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

function loadPureTypeScript(path) {
  const filename = join(root, path);
  const output = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  const execute = new Function('exports', 'require', 'module', '__filename', '__dirname', output);
  execute(module.exports, require, module, filename, dirname(filename));
  return module.exports;
}

const presentation = loadPureTypeScript('src/features/property-details/presentation.ts');
const properties = loadPureTypeScript('src/types/marketplace.ts');
const queryState = loadPureTypeScript('src/lib/query-presentation.ts');

test('property IDs are validated and normalized before requests', () => {
  assert.equal(presentation.isMongoObjectId('507f1f77bcf86cd799439011'), true);
  assert.equal(presentation.normalizePropertyId('507F1F77BCF86CD799439011'), '507f1f77bcf86cd799439011');
  assert.equal(presentation.normalizePropertyId('not-an-id'), '');
  assert.equal(presentation.normalizePropertyId(['507f1f77bcf86cd799439011']), '');
});

test('property API uses the public detail path and the screen uses the required query key', () => {
  const api = read('src/features/marketplace/api.ts');
  const screen = read('src/app/property/[id].tsx');
  assert.match(api, /isMongoObjectId\(propertyId\)/);
  assert.match(api, /`\/properties\/\$\{encodeURIComponent\(propertyId\)\}`/);
  assert.deepEqual(presentation.propertyQueryKey('507f1f77bcf86cd799439011'), ['property', '507f1f77bcf86cd799439011']);
  assert.match(screen, /queryKey: propertyQueryKey\(propertyId\)/);
});

test('public property normalization whitelists fields and drops private extras', () => {
  const normalized = properties.normalizePublicProperty({
    _id: '507f1f77bcf86cd799439011',
    title: 'Public home',
    description: 'Description',
    purpose: 'Sale',
    propertyType: 'House',
    price: 100,
    areaSize: 5,
    areaUnit: 'Marla',
    location: { city: 'Lahore', area: 'DHA', address: 'secret', latitude: 31, longitude: 74 },
    features: { bedrooms: 3 },
    images: ['/api/v1/properties/images/a.jpg'],
    agentId: { _id: '507f1f77bcf86cd799439012', name: 'Agent', email: 'private@example.test', phone: '+923001234567' },
    status: 'published',
    availabilityStatus: 'available',
    privateLocation: { encryptedData: 'secret' },
    moderationNotes: 'secret',
  });
  assert.deepEqual(normalized.location, { city: 'Lahore', area: 'DHA' });
  assert.equal(normalized.agent.email, undefined);
  assert.equal(Object.hasOwn(normalized, 'privateLocation'), false);
  assert.equal(Object.hasOwn(normalized, 'moderationNotes'), false);
});

test('query presentation covers loading, blocking failure, cached refresh failure, and recovery', () => {
  assert.equal(queryState.queryPresentation({ isPending: true, isError: false, isRefetchError: false, hasData: false }).showLoading, true);
  assert.equal(queryState.queryPresentation({ isPending: false, isError: true, isRefetchError: false, hasData: false }).showBlockingError, true);
  const cachedFailure = queryState.queryPresentation({ isPending: false, isError: true, isRefetchError: true, hasData: true });
  assert.equal(cachedFailure.showContent, true);
  assert.equal(cachedFailure.showRefreshWarning, true);
  assert.equal(queryState.queryPresentation({ isPending: false, isError: false, isRefetchError: false, hasData: true }).showRefreshWarning, false);
});

test('installed React Query retains cached property data and clears its error after retry', async () => {
  let fail = false;
  let title = 'Initial';
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new QueryObserver(client, {
    queryKey: ['property', '507f1f77bcf86cd799439011'],
    queryFn: async () => {
      if (fail) throw new Error('refresh failed');
      return { title };
    },
  });
  const unsubscribe = observer.subscribe(() => undefined);
  await observer.refetch();
  fail = true;
  await observer.refetch();
  assert.equal(observer.getCurrentResult().data.title, 'Initial');
  assert.equal(observer.getCurrentResult().isRefetchError, true);
  fail = false;
  title = 'Updated';
  await observer.refetch();
  assert.equal(observer.getCurrentResult().data.title, 'Updated');
  assert.equal(observer.getCurrentResult().isError, false);
  unsubscribe();
});

test('gallery helpers handle empty input, duplicates, and previous/next wrapping', () => {
  assert.deepEqual(presentation.normalizeGalleryImages(undefined), []);
  assert.deepEqual(presentation.normalizeGalleryImages([' a ', '', 'a', 'b']), ['a', 'b']);
  assert.equal(presentation.nextGalleryIndex(0, -1, 3), 2);
  assert.equal(presentation.nextGalleryIndex(2, 1, 3), 0);
  assert.equal(presentation.nextGalleryIndex(4, 1, 0), 0);
});

test('gallery renders an empty state, RemoteImage failures, and an accessible modal close action', () => {
  const gallery = read('src/components/marketplace/PropertyGallery.tsx');
  assert.match(gallery, /No property photos available/);
  assert.match(gallery, /<RemoteImage/);
  assert.match(gallery, /failedText="Property image unavailable"/);
  assert.match(gallery, /onRequestClose=\{\(\) => setViewerOpen\(false\)\}/);
  assert.match(gallery, /accessibilityLabel="Close image viewer"/);
  assert.match(gallery, /accessibilityLabel="Previous property photo"/);
  assert.match(gallery, /accessibilityLabel="Next property photo"/);
});

test('feature groups render supported positive values and omit zero or unknown values', () => {
  const groups = presentation.buildPropertyFeatureGroups({
    rooms: { tvLounges: 2, kitchens: 0, unsupported: 5 },
    outdoor: { balconies: 1 },
    servantQuarter: true,
    interior: ['tiles', 'unsupported'],
    furnishing: 'Semi-furnished',
    electricityMeter: true,
    gasConnection: false,
    community: ['park'],
    nearby: ['hospital'],
  });
  assert.deepEqual(groups.map((group) => group.id), ['rooms', 'outdoor', 'construction', 'utilities', 'community', 'nearby']);
  assert.deepEqual(groups[0].entries, [{ label: 'TV lounges', value: 2 }]);
  assert.equal(groups.flatMap((group) => group.entries).some((entry) => entry.label === 'Gas connection'), false);
  assert.equal(groups.flatMap((group) => group.entries).some((entry) => entry.label === 'unsupported'), false);
  assert.equal(presentation.positivePropertyCount(0), undefined);
  assert.equal(presentation.positivePropertyCount(-1), undefined);
  assert.equal(presentation.positivePropertyCount(3), 3);
});

test('locality links use only public area and city text', () => {
  const links = presentation.getApproximateLocationLinks({ area: 'DHA Phase 6', city: 'Lahore' });
  assert.equal(links.label, 'DHA Phase 6, Lahore');
  assert.match(links.googleMapsUrl, /^https:\/\/www\.google\.com\/maps\/search\//);
  assert.match(links.openStreetMapUrl, /^https:\/\/www\.openstreetmap\.org\/search\?/);
  assert.match(links.googleMapsUrl, /DHA%20Phase%206%2C%20Lahore/);
  assert.equal(presentation.getApproximateLocationLinks({}), undefined);
});

test('agent and agency destinations use existing route helpers', () => {
  const screen = read('src/app/property/[id].tsx');
  assert.match(screen, /const agentId = agent\?\._id/);
  assert.match(screen, /agentId && isMongoObjectId\(agentId\)[\s\S]*router\.push\(agentHref\(agentId\)\)/);
  assert.match(screen, /const agency = agent\?\.agencyName\?\.trim\(\)/);
  assert.match(screen, /\{agency \? \([\s\S]*router\.push\(agencyHref\(agency\)\)/);
  assert.match(screen, /accessibilityRole="link"/);
});

test('property detail supports retry, pull-to-refresh, refresh warnings, and a cold-entry back fallback', () => {
  const screen = read('src/app/property/[id].tsx');
  const discovery = read('src/components/marketplace/DiscoveryScreen.tsx');
  assert.match(screen, /QueryLoading/);
  assert.match(screen, /QueryError/);
  assert.match(screen, /RefreshWarning/);
  assert.match(screen, /RefreshControl/);
  assert.match(screen, /onRetry=\{\(\) => void query\.refetch\(\)\}/);
  assert.match(discovery, /router\.canGoBack\(\) \? router\.back\(\) : router\.replace\('\/home'\)/);
});

test('missing values are conditional while zero lifetime views remain valid', () => {
  const screen = read('src/app/property/[id].tsx');
  assert.match(screen, /positivePropertyCount\(property\.features\?\.bedrooms\)/);
  assert.match(screen, /bedrooms !== undefined/);
  assert.match(screen, /typeof property\.viewsCount === 'number'/);
  assert.match(screen, /property\.purpose === 'Rent'.*> \/ month<\/Text>/s);
});

test('public detail sources never access private-location fields or endpoints', () => {
  const sources = [
    read('src/app/property/[id].tsx'),
    read('src/components/marketplace/PropertyGallery.tsx'),
    read('src/components/marketplace/PropertyFeatureSections.tsx'),
    read('src/features/property-details/presentation.ts'),
    read('src/features/marketplace/api.ts'),
  ].join('\n');
  assert.doesNotMatch(sources, /property\.location\.(address|latitude|longitude)/);
  assert.doesNotMatch(sources, /\.privateLocation\b|\.encryptedData\b|\bshareToken\b/);
  assert.doesNotMatch(sources, /\/private-location|\/location-shares/);
});

test('property details still exclude saving flows', () => {
  const screen = read('src/app/property/[id].tsx');
  assert.doesNotMatch(screen, /saved-properties/i);
});

test('the protected property search screen remains byte-for-byte unchanged', () => {
  const hash = createHash('sha256').update(readFileSync(join(root, 'src/app/properties.tsx'))).digest('hex').toUpperCase();
  assert.equal(hash, '42010E484A192F835C22E3B501287B459F8B0B8FD7333D0F7CB13529C539C6DC');
});
