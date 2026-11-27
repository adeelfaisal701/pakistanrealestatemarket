const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { dirname, extname, resolve } = require('node:path');
const ts = require('typescript');

const mobileRoot = resolve(__dirname, '..');
const compiled = new Map();

function sourceFile(from, request) {
  const base = request.startsWith('@/')
    ? resolve(mobileRoot, 'src', request.slice(2))
    : resolve(dirname(from), request);
  if (extname(base)) return base;
  for (const extension of ['.ts', '.tsx']) {
    try { readFileSync(`${base}${extension}`); return `${base}${extension}`; } catch {}
  }
  return base;
}

function load(relativePath) {
  const filename = resolve(mobileRoot, relativePath);
  if (compiled.has(filename)) return compiled.get(filename).exports;
  const module = { exports: {} };
  compiled.set(filename, module);
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const localRequire = (request) => request.startsWith('.') || request.startsWith('@/')
    ? load(sourceFile(filename, request).slice(mobileRoot.length + 1))
    : require(request);
  new Function('exports', 'require', 'module', code)(module.exports, localRequire, module);
  return module.exports;
}

const normalization = load('src/features/marketplace/url-normalization.ts');
const { normalizeWebsiteUrl, publicAgencyNames } = normalization;
const origin = 'https://gharsafar.vercel.app';
const id = '507f1f77bcf86cd799439011';

test('canonical property slug-ID and legacy bare-ID URLs map to the existing property route', () => {
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/property/modern-house-dha-${id}`), {
    kind: 'native', source: 'property', route: { pathname: '/property/[id]', params: { id } },
  });
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/property/${id.toUpperCase()}`), {
    kind: 'native', source: 'property', route: { pathname: '/property/[id]', params: { id } },
  });
});

test('property identifiers fail closed for malformed, short, extra, and ambiguous forms', () => {
  const invalid = [
    '/property/house-1234',
    `/property/-${id}`,
    `/property/house--${id}`,
    `/property/${id}-${id}`,
    `/property/house-${id}-extra`,
    `/property/house-${id}/photos`,
    `/property/house-${id}?id=${id}`,
  ];
  for (const path of invalid) assert.equal(normalizeWebsiteUrl(`${origin}${path}`).kind, 'rejected', path);
});

test('valid encoded path characters work while encoded separators and malformed escapes are rejected', () => {
  assert.equal(normalizeWebsiteUrl(`${origin}/property/modern%2Dhouse%2D${id}`).kind, 'native');
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/property/modern%2Fhouse-${id}`), { kind: 'rejected', reason: 'invalid-path' });
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/property/house-%ZZ${id}`), { kind: 'rejected', reason: 'malformed-encoding' });
});

test('canonical agent URLs accept uppercase IDs and reject bare or ambiguous identifiers', () => {
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/agents/faisal-khan-${id.toUpperCase()}`), {
    kind: 'native', source: 'agent', route: `/agents/${id}`,
  });
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/agents/${id}`), { kind: 'rejected', reason: 'invalid-identifier' });
  assert.equal(normalizeWebsiteUrl(`${origin}/agents/${id}-${id}`).kind, 'rejected');
});

test('project list and strictly shaped project slugs map to existing native project routes', () => {
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/projects`), { kind: 'native', source: 'projects', route: '/projects' });
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/projects/lake-city-heights`), { kind: 'native', source: 'project', route: '/projects/lake-city-heights' });
  for (const path of ['/projects/Lake-City', '/projects/lake--city', '/projects/lake-city/plan']) {
    assert.equal(normalizeWebsiteUrl(`${origin}${path}`).kind, 'rejected', path);
  }
});

test('property search preserves every supported native filter and validates the website fixed limit', () => {
  const url = `${origin}/properties?purpose=Sale&city=Lahore&area=DHA+Phase+6&propertyType=House&minPrice=1000000&maxPrice=5000000&minArea=5&maxArea=10&areaUnit=Marla&bedrooms=5&feature=interior%3AsolarSystem&sortBy=price_asc&page=2&limit=20`;
  assert.deepEqual(normalizeWebsiteUrl(url), {
    kind: 'native', source: 'properties', route: {
      pathname: '/properties', params: {
        purpose: 'Sale', city: 'Lahore', area: 'DHA Phase 6', propertyType: 'House',
        minPrice: '1000000', maxPrice: '5000000', minArea: '5', maxArea: '10',
        areaUnit: 'Marla', bedrooms: '5', feature: 'interior:solarSystem', sortBy: 'price_asc', page: '2',
      },
    },
  });
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/properties`), { kind: 'native', source: 'properties', route: '/properties' });
  assert.deepEqual(normalizeWebsiteUrl(`${origin}/properties?keyword=Blue%20Area&purpose=Rent`), {
    kind: 'native', source: 'properties', route: { pathname: '/properties', params: { keyword: 'Blue Area', purpose: 'Rent' } },
  });
});

test('property search rejects duplicate, array-shaped, alias-conflicting, and unsupported parameters', () => {
  const queries = [
    'city=Lahore&city=Karachi',
    'purpose=Sale&purpose=Sale',
    'keyword=DHA&area=DHA',
    'city%5B%5D=Lahore',
    'sort=price_asc',
    'unknown=value',
  ];
  for (const query of queries) assert.equal(normalizeWebsiteUrl(`${origin}/properties?${query}`).kind, 'rejected', query);
});

test('property search rejects invalid enums, numbers, text, paging, and page-size overrides', () => {
  const queries = [
    'purpose=Buy', 'propertyType=Villa', 'areaUnit=Acre', 'sortBy=oldest',
    'feature=private%3Asecret', 'minPrice=-1', 'maxArea=NaN', 'minArea=1e3',
    'bedrooms=6', 'bedrooms=1.5', 'page=0', 'page=1.5', 'limit=100',
    `city=${'x'.repeat(101)}`, 'keyword=%20DHA', 'city=Lahore%00',
  ];
  for (const query of queries) assert.deepEqual(normalizeWebsiteUrl(`${origin}/properties?${query}`), { kind: 'rejected', reason: 'invalid-query' }, query);
});

test('agency slugs map only with one authoritative exact-name match', () => {
  const url = `${origin}/agencies/pakistan-estate`;
  assert.deepEqual(normalizeWebsiteUrl(url), { kind: 'browser', reason: 'agency-resolution-required', browserUrl: url });
  assert.deepEqual(normalizeWebsiteUrl(url, { agencyNames: [' Pakistan   Estate ', 'PAKISTAN ESTATE'] }), {
    kind: 'native', source: 'agency', route: '/agencies/profile?name=Pakistan%20Estate',
  });
  assert.equal(normalizeWebsiteUrl(url, { agencyNames: ['Another Agency'] }).reason, 'agency-not-found');
  assert.equal(normalizeWebsiteUrl(url, { agencyNames: ['Pakistan & Estate', 'Pakistan Estate'] }).reason, 'agency-slug-ambiguous');
  assert.equal(normalizeWebsiteUrl(`${origin}/agencies?name=Pakistan%20Estate`).reason, 'agency-name-url');
});

test('public agency names are derived from the existing public-agent shape without case duplicates', () => {
  assert.deepEqual(publicAgencyNames([
    { agencyName: ' Pakistan   Estate ' }, { agencyName: 'pakistan estate' }, { agencyName: '' }, {}, { agencyName: 'City Homes' },
  ]), ['Pakistan Estate', 'City Homes']);
});

test('unknown hosts, unsafe schemes, credentials, and relative inputs are rejected', () => {
  assert.deepEqual(normalizeWebsiteUrl(`http://gharsafar.vercel.app/property/house-${id}`), { kind: 'rejected', reason: 'unsupported-scheme' });
  assert.deepEqual(normalizeWebsiteUrl(`javascript:alert(1)`), { kind: 'rejected', reason: 'unsupported-scheme' });
  assert.deepEqual(normalizeWebsiteUrl(`https://example.com/property/house-${id}`), { kind: 'rejected', reason: 'unapproved-origin' });
  assert.deepEqual(normalizeWebsiteUrl(`https://user@gharsafar.vercel.app/property/house-${id}`), { kind: 'rejected', reason: 'credentials-not-allowed' });
  assert.deepEqual(normalizeWebsiteUrl(`/property/house-${id}`), { kind: 'rejected', reason: 'malformed-url' });
});

test('shared location and unsupported approved-site destinations remain explicit browser fallbacks', () => {
  const shared = `${origin}/shared-location#token=opaque-browser-token`;
  assert.deepEqual(normalizeWebsiteUrl(shared), { kind: 'browser', reason: 'browser-only', browserUrl: shared });
  for (const path of ['/admin', '/admin#agents', '/care-ops/requests', '/care/requests/507f1f77bcf86cd799439011']) {
    assert.equal(normalizeWebsiteUrl(`${origin}${path}`).kind, 'browser', path);
  }
});

test('session marker injection attempts are rejected and never become route params', () => {
  for (const marker of ['buyerSession', 'careSession', 'agentSession']) {
    assert.deepEqual(normalizeWebsiteUrl(`${origin}/properties?${marker}=99`), { kind: 'rejected', reason: 'session-marker-not-allowed' });
    assert.deepEqual(normalizeWebsiteUrl(`${origin}/property/house-${id}?${marker}=99`), { kind: 'rejected', reason: 'session-marker-not-allowed' });
  }
});
