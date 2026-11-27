const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { dirname, extname, resolve } = require('node:path');
const ts = require('typescript');

const mobileRoot = resolve(__dirname, '..');
const origin = 'https://gharsafar.vercel.app';
const id = '507f1f77bcf86cd799439011';
const compiled = new Map();

function loader(overrides = {}) {
  const modules = new Map();
  function sourceFile(from, request) {
    const base = request.startsWith('@/') ? resolve(mobileRoot, 'src', request.slice(2)) : resolve(dirname(from), request);
    if (extname(base)) return base;
    for (const extension of ['.ts', '.tsx']) if (existsSync(`${base}${extension}`)) return `${base}${extension}`;
    return base;
  }
  function load(relativePath) {
    const filename = resolve(mobileRoot, relativePath);
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} };
    modules.set(filename, module);
    if (!compiled.has(filename)) compiled.set(filename, new Function('exports', 'require', 'module', ts.transpileModule(readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText));
    compiled.get(filename)(module.exports, request => {
      if (Object.hasOwn(overrides, request)) return overrides[request];
      if (!request.startsWith('.') && !request.startsWith('@/')) return require(request);
      return load(sourceFile(filename, request).slice(mobileRoot.length + 1));
    }, module);
    return module.exports;
  }
  return load;
}

function harness() {
  let state = { status: 'signedOut', sessionGeneration: 10, user: null };
  let buyerSession;
  let careSession;
  let agentSession;
  const listeners = new Set();
  const clearers = new Set();
  const useSession = selector => selector(state);
  useSession.getState = () => state;
  useSession.subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };
  const auth = { useSession, onSignOut(clear) { clearers.add(clear); return () => clearers.delete(clear); } };
  const load = loader({
    './session-store': auth,
    '@/features/auth/session-store': auth,
    '@/features/buyer/session': { currentBuyerSession: () => buyerSession },
    '@/features/property-care/session': { currentCareSession: () => careSession },
    '@/features/agent/session': { currentAgentSession: () => agentSession },
  });
  const inbound = load('src/features/app-links/inbound.ts');
  const pending = load('src/features/auth/pending-destination.ts');
  function set(next) {
    state = { ...state, ...next };
    listeners.forEach(listener => listener(state));
  }
  function signIn(role, accountId = `${role}-a`) {
    const generation = state.sessionGeneration + 1;
    set({ status: 'signedOut', user: null, sessionGeneration: generation });
    buyerSession = role === 'buyer' ? { accountId, version: 101 } : undefined;
    careSession = role === 'buyer' || role === 'technician' ? { accountId, role, version: 201 } : undefined;
    agentSession = role === 'agent' ? { accountId, version: 301 } : undefined;
    set({ status: 'signedIn', sessionGeneration: generation, user: { id: accountId, role, profileComplete: true } });
  }
  return { inbound, pending, signIn };
}

function androidFilterMatches(data, rawUrl) {
  const url = new URL(rawUrl);
  return data.some(entry => {
    if (`${entry.scheme}:` !== url.protocol || entry.host !== url.hostname) return false;
    if (entry.path !== undefined) return url.pathname === entry.path;
    if (entry.pathPrefix !== undefined) return url.pathname.startsWith(entry.pathPrefix);
    return false;
  });
}

test('Expo app config declares one exact-host autoVerify filter with only approved public paths', () => {
  const app = JSON.parse(readFileSync(resolve(mobileRoot, 'app.json'), 'utf8')).expo;
  assert.equal(app.android.package, 'com.gharsafar.app');
  assert.equal(app.android.intentFilters.length, 1);
  const filter = app.android.intentFilters[0];
  assert.equal(filter.action, 'VIEW');
  assert.equal(filter.autoVerify, true);
  assert.deepEqual(filter.category, ['BROWSABLE', 'DEFAULT']);
  assert.ok(filter.data.every(item => item.scheme === 'https' && item.host === 'gharsafar.vercel.app'));
  assert.deepEqual(filter.data, [
    { scheme: 'https', host: 'gharsafar.vercel.app', pathPrefix: '/property/' },
    { scheme: 'https', host: 'gharsafar.vercel.app', path: '/properties' },
    { scheme: 'https', host: 'gharsafar.vercel.app', path: '/agents' },
    { scheme: 'https', host: 'gharsafar.vercel.app', pathPrefix: '/agents/' },
    { scheme: 'https', host: 'gharsafar.vercel.app', path: '/agencies' },
    { scheme: 'https', host: 'gharsafar.vercel.app', path: '/projects' },
    { scheme: 'https', host: 'gharsafar.vercel.app', pathPrefix: '/projects/' },
  ]);
});

test('Android filters claim approved public paths and exclude protected or browser-only roots', () => {
  const data = JSON.parse(readFileSync(resolve(mobileRoot, 'app.json'), 'utf8')).expo.android.intentFilters[0].data;
  for (const path of [
    `/property/house-${id}`, '/properties?city=Lahore', '/agents', `/agents/person-${id}`,
    '/agencies', '/projects', '/projects/lake-city-heights',
  ]) assert.equal(androidFilterMatches(data, `${origin}${path}`), true, path);
  for (const path of [
    '/', '/shared-location#token=private', '/admin', '/care-ops/requests', '/buyer', '/care',
    '/technician/jobs', '/agent', '/agencies/pakistan-estate',
  ]) assert.equal(androidFilterMatches(data, `${origin}${path}`), false, path);
  assert.equal(androidFilterMatches(data, `https://example.com/property/house-${id}`), false);
  assert.equal(androidFilterMatches(data, `http://gharsafar.vercel.app/property/house-${id}`), false);
});

test('checked-in Android manifest mirrors the exact verified-link filter without broad roots', () => {
  const manifest = readFileSync(resolve(mobileRoot, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /<intent-filter android:autoVerify="true">/);
  assert.match(manifest, /android:scheme="https" android:host="gharsafar\.vercel\.app" android:pathPrefix="\/property\/"/);
  assert.match(manifest, /android:path="\/properties"/);
  assert.match(manifest, /android:path="\/agencies"/);
  assert.match(manifest, /android:pathPrefix="\/projects\/"/);
  const verifiedBlock = manifest.match(/<intent-filter android:autoVerify="true">[\s\S]*?<\/intent-filter>/)[0];
  for (const excluded of ['/shared-location', '/admin', '/care-ops', '/buyer', '/care', '/technician', '/agent']) {
    assert.doesNotMatch(verifiedBlock, new RegExp(`android:path(?:Prefix)?="${excluded.replace('/', '\\/')}(?:/|")`));
  }
});

test('valid public App Links become existing native routes through Phase 6D-1 normalization', () => {
  const { inbound } = harness();
  const handle = inbound.createInboundAppLinkHandler();
  assert.equal(handle({ path: `${origin}/property/modern-house-${id.toUpperCase()}`, initial: true }, 1_000), `/property/${id}`);
  assert.equal(handle({ path: `${origin}/agents/faisal-khan-${id}`, initial: false }, 1_001), `/agents/${id}`);
  assert.equal(handle({ path: `${origin}/projects/lake-city-heights`, initial: false }, 1_002), '/projects/lake-city-heights');
  assert.equal(handle({ path: `${origin}/agencies`, initial: false }, 1_003), '/agencies');
  assert.equal(handle({ path: `${origin}/properties?purpose=Sale&city=Lahore&page=2`, initial: false }, 1_004), '/properties?purpose=Sale&city=Lahore&page=2');
});

test('unknown hosts, unsafe schemes, invalid claimed paths, and unsafe queries produce no route', () => {
  const { inbound } = harness();
  const handle = inbound.createInboundAppLinkHandler();
  for (const path of [
    `https://example.com/property/house-${id}`,
    `http://gharsafar.vercel.app/property/house-${id}`,
    `${origin}/property/not-an-id`,
    `${origin}/property/house-${id}/photos`,
    `${origin}/properties?city=Lahore&city=Karachi`,
    `${origin}/properties?buyerSession=999`,
  ]) assert.equal(handle({ path, initial: true }, 1_000), null, path);
});

test('browser-only and unsupported destinations stay out of native navigation', () => {
  const { inbound } = harness();
  const handle = inbound.createInboundAppLinkHandler();
  for (const path of [
    `${origin}/shared-location#token=opaque`, `${origin}/admin`, `${origin}/care-ops/requests`,
    `${origin}/agencies/pakistan-estate`, `${origin}/agent/calls`,
  ]) assert.equal(handle({ path, initial: false }, 1_000), null, path);
});

test('cold and warm duplicate deliveries navigate once while later or different links remain valid', () => {
  const { inbound } = harness();
  const handle = inbound.createInboundAppLinkHandler();
  const property = `${origin}/property/house-${id}`;
  assert.equal(handle({ path: property, initial: true }, 1_000), `/property/${id}`);
  assert.equal(handle({ path: `${origin}/projects`, initial: false }, 1_500), '/projects');
  assert.equal(handle({ path: property, initial: false }, 1_501), null);
  assert.equal(handle({ path: property, initial: false }, 3_001), `/property/${id}`);
});

test('protected inbound URLs use Phase 6D-2 pending restoration and never accept external markers', () => {
  const h = harness();
  const handle = h.inbound.createInboundAppLinkHandler();
  assert.equal(handle({ path: `${origin}/buyer/saved-properties`, initial: true }, 1_000), '/login');
  assert.equal(handle({ path: `${origin}/buyer/saved-properties`, initial: false }, 1_100), null);
  h.signIn('buyer', 'buyer-a');
  const restoration = h.pending.beginPendingDestinationRestoration(1_200);
  assert.deepEqual(restoration.route, { pathname: '/buyer', params: { view: 'saved-properties', buyerSession: '101' } });
  assert.equal(h.pending.beginPendingDestinationRestoration(1_200).kind, 'none');

  const injected = harness();
  assert.equal(injected.inbound.createInboundAppLinkHandler()({ path: `${origin}/care?careSession=999`, initial: true }, 1_000), null);
  assert.equal(injected.pending.hasPendingDestination(), false);
});

test('Href conversion rejects missing dynamics, external strings, and non-scalar params', () => {
  const { inbound } = harness();
  assert.equal(inbound.internalPathFromHref({ pathname: '/property/[id]', params: { id } }), `/property/${id}`);
  assert.equal(inbound.internalPathFromHref({ pathname: '/property/[id]', params: {} }), undefined);
  assert.equal(inbound.internalPathFromHref('https://example.com'), undefined);
  assert.equal(inbound.internalPathFromHref('/../admin'), undefined);
  assert.equal(inbound.internalPathFromHref({ pathname: '/properties', params: { city: ['Lahore'] } }), undefined);
});

test('+native-intent delegates both launch modes and fails closed without throwing', () => {
  const load = loader({ '@/features/app-links/inbound': { redirectInboundSystemPath: event => event.initial ? '/projects' : '/agents' } });
  const nativeIntent = load('src/app/+native-intent.tsx');
  assert.equal(nativeIntent.redirectSystemPath({ path: `${origin}/projects`, initial: true }), '/projects');
  assert.equal(nativeIntent.redirectSystemPath({ path: `${origin}/agents`, initial: false }), '/agents');

  const failing = loader({ '@/features/app-links/inbound': { redirectInboundSystemPath() { throw new Error('synthetic'); } } })('src/app/+native-intent.tsx');
  assert.equal(failing.redirectSystemPath({ path: 'not-a-url', initial: true }), null);
});

test('no release association file or signing fingerprint is fabricated', () => {
  assert.equal(existsSync(resolve(mobileRoot, '../frontend/public/.well-known/assetlinks.json')), false);
  const app = readFileSync(resolve(mobileRoot, 'app.json'), 'utf8');
  const manifest = readFileSync(resolve(mobileRoot, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.doesNotMatch(app, /sha256_cert_fingerprints|certificateHash/i);
  assert.doesNotMatch(manifest, /sha256_cert_fingerprints|certificateHash/i);
});
