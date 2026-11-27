const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const root = join(__dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

function loadTypeScript(path, mocks = {}) {
  const filename = join(root, path);
  const output = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  const localRequire = (specifier) => Object.hasOwn(mocks, specifier) ? mocks[specifier] : require(specifier);
  const execute = new Function('exports', 'require', 'module', '__filename', '__dirname', output);
  execute(module.exports, localRequire, module, filename, dirname(filename));
  return module.exports;
}

const identifiers = loadTypeScript('src/features/analytics/identifiers.ts');
const actions = loadTypeScript('src/features/property-details/contact-actions.ts');
const propertyId = '507f1f77bcf86cd799439011';

test('UUID helpers create valid, unique version-4 analytics IDs', () => {
  const first = identifiers.createUuidV4();
  const second = identifiers.createUuidV4();
  assert.equal(identifiers.isUuidV4(first), true);
  assert.equal(identifiers.isUuidV4(second), true);
  assert.notEqual(first, second);
  assert.equal(identifiers.isUuidV4('507f1f77bcf86cd799439011'), false);
  assert.equal(identifiers.isUuidV4('00000000-0000-1000-8000-000000000000'), false);
});

test('the securely stored anonymous visitor is reused and concurrent loads are deduplicated', async () => {
  const stored = '7e78e1d2-a94a-48c2-8cdb-baa35ec207af';
  let reads = 0;
  let writes = 0;
  const visitor = loadTypeScript('src/features/analytics/visitor.ts', {
    'expo-secure-store': {
      getItemAsync: async () => { reads += 1; return stored; },
      setItemAsync: async () => { writes += 1; },
    },
    '@/features/analytics/identifiers': identifiers,
  });
  const values = await Promise.all([
    visitor.getAnalyticsVisitorId(),
    visitor.getAnalyticsVisitorId(),
    visitor.getAnalyticsVisitorId(),
  ]);
  assert.deepEqual(values, [stored, stored, stored]);
  assert.equal(reads, 1);
  assert.equal(writes, 0);
});

test('an invalid stored visitor is replaced once with a valid persistent UUID', async () => {
  let saved;
  let reads = 0;
  let writes = 0;
  const visitor = loadTypeScript('src/features/analytics/visitor.ts', {
    'expo-secure-store': {
      getItemAsync: async () => { reads += 1; return 'invalid'; },
      setItemAsync: async (_key, value) => { writes += 1; saved = value; },
    },
    '@/features/analytics/identifiers': identifiers,
  });
  const first = await visitor.getAnalyticsVisitorId();
  const second = await visitor.getAnalyticsVisitorId();
  assert.equal(identifiers.isUuidV4(first), true);
  assert.equal(second, first);
  assert.equal(saved, first);
  assert.equal(reads, 1);
  assert.equal(writes, 1);
});

test('a property screen visit can claim its view ID exactly once across rerenders', () => {
  const viewId = identifiers.createUuidV4();
  const visit = actions.createPropertyViewVisit(propertyId, viewId);
  assert.equal(actions.claimPropertyView(visit, propertyId), viewId);
  assert.equal(actions.claimPropertyView(visit, propertyId), undefined);
  assert.equal(actions.claimPropertyView(visit, '507f1f77bcf86cd799439012'), undefined);

  const nextVisitId = identifiers.createUuidV4();
  const nextVisit = actions.createPropertyViewVisit(propertyId, nextVisitId);
  assert.equal(actions.claimPropertyView(nextVisit, propertyId), nextVisitId);
  assert.notEqual(nextVisitId, viewId);
});

test('the view hook records only after property success and accepts only backend view counts', () => {
  const hook = read('src/features/property-details/use-property-view-analytics.ts');
  const analytics = read('src/features/property-details/analytics.ts');
  assert.match(hook, /if \(!property \|\| property\.id !== propertyId \|\| !visitRef\.current\) return/);
  assert.match(hook, /claimPropertyView\(visitRef\.current, propertyId\)/);
  assert.match(hook, /recordPropertyEvent\(propertyId, 'view', viewId\)/);
  assert.match(hook, /\.catch\(\(\) => undefined\)/);
  assert.match(hook, /queryClient\.setQueryData<MarketplaceProperty>/);
  assert.match(analytics, /Number\.isSafeInteger\(result\.viewsCount\).*result\.viewsCount >= 0/s);
});

test('property analytics use the exact public endpoints and minimal UUID payload', () => {
  const analytics = read('src/features/property-details/analytics.ts');
  assert.match(analytics, /`\/properties\/\$\{encodeURIComponent\(propertyId\)\}\/\$\{event\}`/);
  assert.match(analytics, /visitorId,/);
  assert.match(analytics, /event === 'view' \? \{ viewId \} : \{\}/);
  assert.doesNotMatch(analytics, /address|latitude|longitude|privateLocation|encryptedData|shareToken/);
});

test('property analytics send validated IDs and trust only valid response counts', async () => {
  const visitorId = '7e78e1d2-a94a-48c2-8cdb-baa35ec207af';
  const viewId = identifiers.createUuidV4();
  const requests = [];
  const analytics = loadTypeScript('src/features/property-details/analytics.ts', {
    '@/lib/api-client': {
      apiClient: {
        post: async (path, body) => {
          requests.push({ path, body });
          return { data: { data: { tracked: true, viewsCount: requests.length === 1 ? 41 : -4 } } };
        },
      },
    },
    '@/features/analytics/visitor': { getAnalyticsVisitorId: async () => visitorId },
    '@/features/analytics/identifiers': identifiers,
    '@/features/property-details/presentation': { isMongoObjectId: (value) => /^[a-f\d]{24}$/i.test(value) },
  });

  assert.deepEqual(await analytics.recordPropertyEvent(propertyId, 'view', viewId), { tracked: true, viewsCount: 41 });
  assert.deepEqual(requests[0], {
    path: `/properties/${propertyId}/view`,
    body: { visitorId, viewId },
  });
  assert.deepEqual(await analytics.recordPropertyEvent(propertyId, 'call-click'), { tracked: true });
  assert.deepEqual(requests[1], {
    path: `/properties/${propertyId}/call-click`,
    body: { visitorId },
  });
  await assert.rejects(analytics.recordPropertyEvent(propertyId, 'view', 'invalid'), /view identifier is invalid/);
  assert.equal(requests.length, 2);
});

test('phone normalization matches the website and constructs only safe dialer destinations', () => {
  assert.equal(actions.normalizeInternationalPhone('0300 1234567'), '923001234567');
  assert.equal(actions.normalizeInternationalPhone('+92 300 1234567'), '923001234567');
  assert.equal(actions.normalizeInternationalPhone('0092-300-1234567'), '923001234567');
  assert.equal(actions.normalizeInternationalPhone('3001234567'), '923001234567');
  assert.equal(actions.telephoneUrl('0300 1234567'), 'tel:+923001234567');
  assert.equal(actions.telephoneUrl('not available'), undefined);
  assert.equal(actions.telephoneUrl('123'), undefined);
});

test('WhatsApp uses a fixed HTTPS origin, normalized phone, and encoded property message', () => {
  const message = 'Salam, interested in House A\nDHA Lahore.';
  const url = actions.whatsappUrl('0300 1234567', message);
  assert.match(url, /^https:\/\/wa\.me\/923001234567\?text=/);
  const parsed = new URL(url);
  assert.equal(parsed.protocol, 'https:');
  assert.equal(parsed.hostname, 'wa.me');
  assert.equal(parsed.pathname, '/923001234567');
  assert.equal(parsed.searchParams.get('text'), 'Salam, interested in House A DHA Lahore.');
  assert.equal(actions.whatsappUrl('missing', message), undefined);
});

test('share content is property-specific, canonical, and contains public locality only', () => {
  const share = actions.buildPropertyShareContent({
    id: propertyId,
    title: 'The 5 Marla House in DHA',
    propertyType: 'House',
    purpose: 'Sale',
    formattedPrice: 'PKR 2.5 Crore',
    location: {
      area: 'DHA Phase 6',
      city: 'Lahore',
      address: 'private street',
      latitude: 31.5,
      longitude: 74.4,
    },
    privateLocation: { encryptedData: 'secret' },
  });
  assert.equal(share.url, `https://gharsafar.vercel.app/property/5-marla-house-dha-${propertyId}`);
  assert.match(share.message, /The 5 Marla House in DHA/);
  assert.match(share.message, /PKR 2\.5 Crore/);
  assert.match(share.message, /DHA Phase 6, Lahore/);
  assert.doesNotMatch(share.message, /private street|31\.5|74\.4|secret/);
  assert.equal(actions.publicPropertyUrl({ id: 'bad', title: 'Home', location: {} }), undefined);
});

test('unavailable or unknown listings never enable contact actions', () => {
  assert.equal(actions.propertyContactIsAvailable('available'), true);
  assert.equal(actions.propertyContactIsAvailable(' AVAILABLE '), true);
  assert.equal(actions.propertyContactIsAvailable('sold'), false);
  assert.equal(actions.propertyContactIsAvailable('rented'), false);
  assert.equal(actions.propertyContactIsAvailable('reserved'), false);
  assert.equal(actions.propertyContactIsAvailable('unavailable'), false);
  assert.equal(actions.propertyContactIsAvailable(undefined), false);
});

test('analytics failure does not block an external action and Linking failure remains observable', async () => {
  const order = [];
  await actions.trackBeforeExternalAction(
    async () => { order.push('track'); throw new Error('analytics unavailable'); },
    async () => { order.push('open'); },
  );
  assert.deepEqual(order, ['track', 'open']);

  let openedWhileTrackingPending = false;
  await actions.trackBeforeExternalAction(
    () => new Promise(() => undefined),
    async () => { openedWhileTrackingPending = true; },
  );
  assert.equal(openedWhileTrackingPending, true);

  await assert.rejects(
    actions.trackBeforeExternalAction(async () => undefined, async () => { throw new Error('linking unavailable'); }),
    /linking unavailable/,
  );
});

test('native contact UI handles missing phones, share, and Linking errors without logging numbers', () => {
  const component = read('src/components/marketplace/PropertyContactActions.tsx');
  assert.match(component, /The agent contact number is missing or invalid/);
  assert.match(component, /Contact actions are unavailable because this listing is/);
  assert.match(component, /await Share\.share/);
  assert.match(component, /await trackBeforeExternalAction/);
  assert.match(component, /Linking\.openURL\(destination\)/);
  assert.match(component, /Alert\.alert\(`\$\{label\} unavailable`/);
  assert.doesNotMatch(component, /console\.(log|warn|error)|privateLocation|encryptedData|latitude|longitude|address/);
});

test('Phase 2C sources still exclude saving flows', () => {
  const sources = [
    read('src/app/property/[id].tsx'),
    read('src/components/marketplace/PropertyContactActions.tsx'),
    read('src/features/property-details/analytics.ts'),
    read('src/features/property-details/contact-actions.ts'),
    read('src/features/property-details/use-property-view-analytics.ts'),
  ].join('\n');
  assert.doesNotMatch(sources, /saved-properties/i);
});

test('the protected property search screen remains byte-for-byte unchanged', () => {
  const hash = createHash('sha256').update(readFileSync(join(root, 'src/app/properties.tsx'))).digest('hex').toUpperCase();
  assert.equal(hash, '42010E484A192F835C22E3B501287B459F8B0B8FD7333D0F7CB13529C539C6DC');
});
