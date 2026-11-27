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

function property(overrides = {}) {
  const base = {
    id: '507f1f77bcf86cd799439011',
    title: 'Current house',
    description: '',
    purpose: 'Sale',
    propertyType: 'House',
    price: 100,
    areaSize: 100,
    areaUnit: 'Marla',
    location: { city: 'Lahore', area: 'DHA Phase 6' },
    images: ['/image.jpg'],
    status: 'published',
    availabilityStatus: 'available',
    viewsCount: 10,
  };
  return { ...base, ...overrides, location: { ...base.location, ...(overrides.location ?? {}) } };
}

const noopMarketplaceApi = { fetchPublicProperties: async () => [] };
const similar = loadTypeScript('src/features/property-details/similar-properties.ts', {
  '@/features/marketplace/api': noopMarketplaceApi,
});

test('similar properties issue the exact same-area and city-only requests concurrently', async () => {
  const calls = [];
  let releases = [];
  const fetcher = (params) => {
    calls.push(params);
    return new Promise((resolve) => releases.push(resolve));
  };
  const pending = similar.fetchSimilarProperties(property(), fetcher);
  assert.deepEqual(calls, [
    { city: 'Lahore', limit: 100, area: 'DHA Phase 6' },
    { city: 'Lahore', limit: 100 },
  ]);
  assert.equal(releases.length, 2);
  releases[0]([]);
  releases[1]([]);
  assert.deepEqual(await pending, []);
  assert.equal(similar.SIMILAR_PROPERTIES_REQUEST_LIMIT, 100);
});

test('candidate merging deduplicates and applies the exact website exclusions', () => {
  const current = property();
  const duplicate = property({ id: '507f1f77bcf86cd799439012', title: 'Duplicate candidate' });
  const reserved = property({ id: '507f1f77bcf86cd799439013', availabilityStatus: 'reserved' });
  const unavailable = property({ id: '507f1f77bcf86cd799439014', availabilityStatus: 'unavailable' });
  const sold = property({ id: '507f1f77bcf86cd799439015', availabilityStatus: 'sold' });
  const rented = property({ id: '507f1f77bcf86cd799439016', availabilityStatus: 'rented' });
  const ended = property({ id: '507f1f77bcf86cd799439017', availabilityStatus: 'ended' });
  const draft = property({ id: '507f1f77bcf86cd799439018', status: 'draft' });
  const ranked = similar.rankSimilarProperties(current, [
    [current, duplicate, reserved, sold, draft],
    [{ ...duplicate, title: 'Latest duplicate value' }, unavailable, rented, ended],
  ]);
  assert.deepEqual(ranked.map((item) => item.id), [duplicate.id, reserved.id, unavailable.id]);
  assert.equal(ranked[0].title, 'Latest duplicate value');
});

test('scoring ports the exact website weights and area/price ratio formulas', () => {
  const current = property();
  assert.equal(similar.similarPropertyScore(property({ id: '507f1f77bcf86cd799439012' }), current), 111175);
  const different = property({
    id: '507f1f77bcf86cd799439013',
    purpose: 'Rent',
    propertyType: 'Flat',
    price: 25,
    areaSize: 50,
    location: { city: 'Karachi', area: 'Clifton' },
  });
  assert.equal(similar.similarPropertyScore(different, current), 31.25);
  const zeroes = property({ id: '507f1f77bcf86cd799439014', price: 0, areaSize: 0 });
  assert.equal(similar.similarPropertyScore(zeroes, property({ price: 0, areaSize: 0 })), 111100);
});

test('ranking is descending, capped at four, and preserves website tie insertion order', () => {
  const current = property();
  const candidates = [1, 2, 3, 4, 5].map((number) => property({
    id: `507f1f77bcf86cd79943901${number + 1}`,
    title: `Candidate ${number}`,
  }));
  const ranked = similar.rankSimilarProperties(current, [candidates]);
  assert.equal(ranked.length, 4);
  assert.deepEqual(ranked.map((item) => item.title), ['Candidate 1', 'Candidate 2', 'Candidate 3', 'Candidate 4']);

  const weak = property({ id: '507f1f77bcf86cd799439020', location: { city: 'Karachi', area: 'Clifton' }, propertyType: 'Flat' });
  const strong = property({ id: '507f1f77bcf86cd799439021' });
  assert.deepEqual(similar.rankSimilarProperties(current, [[weak, strong]]).map((item) => item.id), [strong.id, weak.id]);
});

test('one successful request is displayed silently while two failures reject', async () => {
  const candidate = property({ id: '507f1f77bcf86cd799439012' });
  let call = 0;
  const partial = await similar.fetchSimilarProperties(property(), async () => {
    call += 1;
    if (call === 1) throw new Error('area request failed');
    return [candidate];
  });
  assert.deepEqual(partial.map((item) => item.id), [candidate.id]);

  await assert.rejects(
    similar.fetchSimilarProperties(property(), async () => { throw new Error('listing service unavailable'); }),
    /listing service unavailable/,
  );
});

test('the query key contains only fields affecting matching and ignores viewsCount', () => {
  const first = property({ viewsCount: 10 });
  const analyticsUpdate = property({ viewsCount: 11 });
  assert.deepEqual(similar.similarPropertiesQueryKey(first), similar.similarPropertiesQueryKey(analyticsUpdate));
  assert.deepEqual(similar.similarPropertiesQueryKey(first), [
    'property', first.id, 'similar', 'Lahore', 'DHA Phase 6', 'House', 'Sale', 100, 100,
  ]);
  assert.doesNotMatch(read('src/features/property-details/similar-properties.ts'), /viewsCount/);
});

test('native section provides loading, retained-refresh, error, retry, and empty states', () => {
  const section = read('src/components/marketplace/SimilarPropertiesSection.tsx');
  assert.match(section, /useQuery\(/);
  assert.match(section, /similarPropertiesQueryKey\(property\)/);
  assert.match(section, /queryPresentation\(/);
  assert.match(section, /<QueryLoading label="Loading similar properties…"/);
  assert.match(section, /<QueryError[\s\S]*query\.refetch\(\)/);
  assert.match(section, /<RefreshWarning[\s\S]*Showing the last available results/);
  assert.match(section, /No similar published listings are available right now/);
});

test('compact cards use image fallback, public fields, Save, and native detail navigation', () => {
  const card = read('src/components/marketplace/SimilarPropertyCard.tsx');
  assert.match(card, /<RemoteImage/);
  assert.match(card, /fallback=\{<Building2/);
  assert.match(card, /formatDetailPrice\(property\.price\)/);
  assert.match(card, /formatLandArea\(property\.areaSize, property\.areaUnit\)/);
  assert.match(card, /property\.location\.area, property\.location\.city/);
  assert.match(card, /router\.push\(propertyHref\(property\.id, property\.title\)\)/);
  assert.match(card, /View details/);
  assert.match(card, /<PropertySaveControl propertyId=\{property\.id\} title=\{property\.title\} style=\{styles\.save\} \/>/);
  assert.doesNotMatch(card, /laterHref/);
});

test('detail placement follows location and keeps private-location behavior excluded', () => {
  const screen = read('src/app/property/[id].tsx');
  const agent = screen.indexOf('<AgentPanel property={property}>{contactRow(openConversation)}</AgentPanel>');
  const description = screen.indexOf('Property Description');
  const location = screen.indexOf('<ApproximateMap key={location.label}');
  const similarPromotion = screen.indexOf('placement="property_detail_similar"');
  const similarProperties = screen.indexOf('<SimilarPropertiesSection property={property} />');
  assert.ok(agent >= 0 && agent < description);
  assert.ok(location >= 0 && location < similarPromotion);
  assert.ok(similarPromotion < similarProperties);
  const sources = [
    screen,
    read('src/components/marketplace/SimilarPropertiesSection.tsx'),
    read('src/components/marketplace/SimilarPropertyCard.tsx'),
    read('src/features/property-details/similar-properties.ts'),
  ].join('\n');
  assert.doesNotMatch(sources, /SponsoredSlot|privateLocation|encryptedData|shareToken|latitude|longitude|location\.address|private-location|location-shares/i);
});

test('protected chat, reporting, contact, analytics, search, and foundation files are unchanged', () => {
  const expected = {
    'src/config/env.ts': '90830B9CE5CF195FC681640F1357BEFB83ECBD564219E102E02925938CD0D4C6',
    'src/lib/secure-storage.ts': '95CA7FF2CF0A2609DBAC2F076AFF45F18275DB92DD1B5C3099AF2D862C18FF56',
    'src/features/auth/session-store.ts': 'C5290985E62A08730493BE8604B07A2CE1A053D08E88636A6EAFBFB3698ED7BB',
    'src/app/_layout.tsx': '1951511D405FF8846431F1939D07CAF1BE559A0E19DFE52B2A0A4D918F7FFF32',
    'src/app/properties.tsx': '1871C1BAD3CE22CDB98F8D177152956D3B8264AF09E363A3A7DCCAC5BD66AC28',
    'src/features/public-interactions/client.ts': 'D34EE070267F12C44E2F0D89730A2EA2F1E7315BC2D4CC45962181592D560259',
    'src/features/property-conversations/types.ts': 'F83E7269EADAFC38BF2DF895B1D749D8C5AA29BFB7CDD743587EA1D876BCF117',
    'src/features/property-conversations/api.ts': 'FD3419276ED547858D432443E95EEB871BE35516A8BBA4C5005E3FDE19773639',
    'src/features/property-conversations/storage.ts': '8E5AFEB6F0F25931FB2CC3610AE0EF6E289595D19BC1FCB9356F005D40F3BB54',
    'src/features/property-conversations/validation.ts': '219A99F5DE8C6E76009A2DF880A0BC9BC9BEDA3CE7E7AFB15C033860A8CDCE70',
    'src/components/marketplace/PropertyVisitorConversation.tsx': '1768B5AA16A5D18B19B47137BA048C6A1DDFE7D67924C73D1A967ECD59ACBB97',
    'src/features/property-reports/types.ts': '8420B8288DEAE5EC1720D0CFB33DB0FA5D4403D914B783DBD1C5F7D16779E0FB',
    'src/features/property-reports/validation.ts': 'E85D801AA1C2258EFC566D411D5FA1EE233AB14765642E4E1CC3808EEF1E5DB2',
    'src/features/property-reports/api.ts': '033883BA07D38D271541B35071D931A4D45B88FFF323CE7BD412296F40AE4E61',
    'src/components/marketplace/PropertyReportForm.tsx': '1F7F885DD3EB04DF7B87DF23A533F8ECB7FBEFA209A3BF1ECBE8CA398AF3E14C',
    'src/components/marketplace/PropertyContactActions.tsx': '6CC6E1261FE365BFCCD03A9E96408DC299526F9E58F4BDC8D29A9ED0D37115F7',
    'src/features/property-details/analytics.ts': '292D3DD736026FD3FFF3DCA766A6503123B369EEE48BD78F81CA7DB56F93C133',
    'src/features/property-details/contact-actions.ts': '7A4D77B81BEA23673A9CD9B23D7C4E8EF20F2AE42004897ABD24C2A965A62641',
    'src/features/property-details/use-property-view-analytics.ts': '7261E3335BC233A4EA77F0CF246C02F4A894B6E71A2EC000CDA331031D53723A',
  };
  for (const [path, hash] of Object.entries(expected)) {
    const actual = createHash('sha256').update(readFileSync(join(root, path))).digest('hex').toUpperCase();
    assert.equal(actual, hash, path);
  }
});
