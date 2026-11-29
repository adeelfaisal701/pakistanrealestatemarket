const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
// Execute real TypeScript with native modules replaced by failure-capable
// doubles. No Metro, device, backend, environment file, or database is used.
function load(file, mocks = {}, globals = {}) {
  const filename = path.join(root, file);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, {
    exports, URL, console, ...globals,
    require(name) {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (/\.(png|jpg)$/.test(name)) return name;
      if (name.endsWith('.json') && name.startsWith('.')) return require(path.resolve(path.dirname(filename), name));
      throw new Error(`Unexpected import: ${name}`);
    },
  }, { filename });
  return exports;
}

const profiles = require('../eas.json').build;
const localTestProfiles = require('../test-api-policy.json');
const app = require('../app.json').expo;
function buildConfig(profile, env = {}) {
  return load('app.config.ts', {}, { process: { env: { EAS_BUILD_PROFILE: profile, ...env } } }).default({ config: app });
}
function runtimeConfig(config, env, dev = false) {
  return load('src/config/env.ts', { 'expo-constants': { expoConfig: config } }, { process: { env }, __DEV__: dev });
}

test('Android push configuration remains disabled without a Firebase config path', () => {
  const unconfigured = buildConfig('');
  assert.equal(unconfigured.extra.nativePushEnabled, false);
  assert.equal(unconfigured.android.googleServicesFile, undefined);
  const configured = buildConfig('', { GOOGLE_SERVICES_JSON: './google-services.json' });
  assert.equal(configured.extra.nativePushEnabled, true);
  assert.equal(configured.android.googleServicesFile, './google-services.json');
  const notificationPlugin = configured.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-notifications');
  assert.equal(notificationPlugin[1].defaultChannel, 'ghar-safar-updates');
});

test('actual Expo config resolver and runtime validate test profiles and production', () => {
  const { getConfig } = require('@expo/config');
  const names = ['EAS_BUILD_PROFILE', 'EXPO_PUBLIC_API_BASE_URL', 'EXPO_PUBLIC_ALLOW_LOCAL_HTTP_API'];
  const previous = names.map((name) => process.env[name]);
  try {
    for (const [profile, definition] of [...Object.entries(profiles), ['production', { env: { EXPO_PUBLIC_API_BASE_URL: 'https://api.example.test/api/v1' } }]]) {
      for (const name of names) delete process.env[name];
      Object.assign(process.env, definition.env, { EAS_BUILD_PROFILE: profile });
      const config = getConfig(root).exp;
      const isLocalTestProfile = Object.hasOwn(localTestProfiles, profile);
      assert.equal(config.extra.mobileTestProfile, isLocalTestProfile ? profile : '');
      assert.equal(config.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties')[1].android.usesCleartextTraffic, isLocalTestProfile);
      assert.equal(runtimeConfig(config, definition.env).API_BASE_URL, definition.env.EXPO_PUBLIC_API_BASE_URL);
      if (!isLocalTestProfile) assert.throws(() => runtimeConfig(config, profiles['mobile-test-phone'].env), /HTTPS/);
    }
  } finally {
    names.forEach((name, index) => previous[index] === undefined ? delete process.env[name] : process.env[name] = previous[index]);
  }
});

test('production resolves HTTPS-only and rejects inherited test flags and HTTP', () => {
  const env = { EXPO_PUBLIC_API_BASE_URL: 'https://api.example.test/api/v1' };
  const config = buildConfig('production', env);
  assert.equal(config.extra.mobileTestProfile, '');
  assert.equal(config.plugins.at(-1)[1].android.usesCleartextTraffic, false);
  assert.equal(runtimeConfig(config, env).API_ORIGIN, 'https://api.example.test');
  assert.throws(() => buildConfig('production', profiles['mobile-test-phone'].env), /Local HTTP/);
  assert.throws(() => runtimeConfig(config, profiles['mobile-test-phone'].env), /HTTPS/);
  assert.throws(() => runtimeConfig(config, profiles['mobile-test-apk'].env), /HTTPS/);
});

test('HTTP is bound to exact profile, host, port, path and explicit opt-in', () => {
  const profile = 'mobile-test-phone';
  const env = profiles[profile].env;
  const config = buildConfig(profile, env);
  for (const url of [
    'http://192.168.18.229:5100/api/v1', 'http://example.test:5100/api/v1',
    'http://192.168.18.228:5000/api/v1', profiles['mobile-test-apk'].env.EXPO_PUBLIC_API_BASE_URL,
    'http://user:password@192.168.18.228:5100/api/v1',
    `${env.EXPO_PUBLIC_API_BASE_URL}?x=1`, `${env.EXPO_PUBLIC_API_BASE_URL}#fragment`,
    'not-a-url',
  ]) {
    assert.throws(() => runtimeConfig(config, { ...env, EXPO_PUBLIC_API_BASE_URL: url }));
  }
  assert.throws(() => runtimeConfig(config, { ...env, EXPO_PUBLIC_ALLOW_LOCAL_HTTP_API: '0' }), /HTTPS/);
  assert.throws(() => buildConfig(profile, { ...env, EXPO_PUBLIC_API_BASE_URL: 'http://example.test/api/v1' }));
  assert.throws(() => runtimeConfig(buildConfig(''), env), /HTTPS/);
  assert.equal(runtimeConfig(buildConfig(''), profiles['mobile-test-apk'].env, true).API_BASE_URL,
    profiles['mobile-test-apk'].env.EXPO_PUBLIC_API_BASE_URL);
  assert.throws(() => runtimeConfig(buildConfig(''), env, true), /HTTPS/);
});

test('a phone build can bind a new private LAN address without accepting a runtime override', () => {
  const env = { ...profiles['mobile-test-phone'].env, EXPO_PUBLIC_API_BASE_URL: 'http://172.18.0.15:5000/api/v1' };
  const config = buildConfig('mobile-test-phone', env);
  assert.equal(runtimeConfig(config, env).API_BASE_URL, env.EXPO_PUBLIC_API_BASE_URL);
  assert.throws(() => runtimeConfig(config, profiles['mobile-test-phone'].env), /HTTPS/);
  for (const url of ['http://10.0.2.2:5000/api/v1', 'http://172.32.0.15:5000/api/v1', 'http://192.168.1.10:5100/api/v1']) {
    assert.throws(() => buildConfig('mobile-test-phone', { ...env, EXPO_PUBLIC_API_BASE_URL: url }));
  }
});

test('mobile failures distinguish unreachable endpoints from HTTP, timeout and client errors', () => {
  const baseURL = profiles['mobile-test-phone'].env.EXPO_PUBLIC_API_BASE_URL;
  const API_ORIGIN = new URL(baseURL).origin;
  const { getApiErrorMessage } = load('src/lib/api-client.ts', {
    './marketplace-label': {},
    axios: { create: () => ({ interceptors: { request: { use() {} }, response: { use() {} } } }), isAxiosError: error => error?.isAxiosError },
    '@/config/env': { API_BASE_URL: baseURL, API_ORIGIN },
    '@/lib/media-url': {},
    '@/lib/secure-storage': {},
  });
  const message = (error) => getApiErrorMessage({ isAxiosError: true, ...error });
  assert.match(message({ code: 'ERR_NETWORK', config: { baseURL } }), /192\.168\.43\.8:5000/);
  assert.match(message({ code: 'ECONNABORTED' }), /too long/);
  assert.match(message({ response: { status: 401 } }), /Authentication/);
  assert.match(message({ response: { status: 403 } }), /permission/);
  assert.match(message({ response: { status: 503 } }), /HTTP 503/);
  assert.equal(message({ response: { status: 422, data: { message: ['Invalid city'] } } }), 'Invalid city');
  assert.equal(message({ code: 'ERR_BAD_OPTION_VALUE', message: 'Invalid request option' }), 'Invalid request option');
});

function nativeStore(overrides = {}) {
  const data = new Map();
  const calls = [];
  return { data, calls, module: {
    getItemAsync: async (key) => data.get(key) ?? null,
    setItemAsync: async (key, value) => { calls.push(['set', key]); data.set(key, value); },
    deleteItemAsync: async (key) => { calls.push(['delete', key]); data.delete(key); },
    ...overrides,
  } };
}
function storage(native) { return load('src/lib/secure-storage.ts', { 'expo-secure-store': native.module }); }

test('storage read/write errors are sanitized and partial login cannot reuse a token', async () => {
  const native = nativeStore({ getItemAsync: async () => { throw new Error('sensitive native detail'); } });
  const store = storage(native);
  await assert.rejects(store.getToken(), (error) => error instanceof store.SessionStorageError && !error.message.includes('sensitive'));
  const writes = nativeStore({ setItemAsync: async () => { throw new Error('sensitive native detail'); } });
  const failed = storage(writes);
  await assert.rejects(failed.saveSession('test-token', {}, 'real-estate'), /secure session storage/);
  assert.equal(await failed.getToken(), null);
  assert.equal(writes.calls.filter(([action]) => action === 'delete').length, 3);
});

test('login commits token last; logout attempts every key and suppresses undeleted token', async () => {
  const native = nativeStore();
  const store = storage(native);
  await store.saveSession('test-token', {}, 'real-estate');
  assert.equal(native.calls.filter(([action]) => action === 'set').at(-1)[1], 'auth_token');
  assert.equal(await store.getToken(), 'test-token');
  native.module.deleteItemAsync = async (key) => { native.calls.push(['delete', key]); throw new Error('delete failed'); };
  await assert.rejects(store.clearSession(), /secure session storage/);
  assert.equal(native.calls.filter(([action]) => action === 'delete').length, 3);
  assert.equal(await store.getToken(), null);
  assert.equal(await store.getStoredArea(), null);
});

function session(options = {}) {
  let state;
  let handler;
  const secure = options.storage ?? storage(nativeStore());
  const profile = options.profile ?? (async () => ({ _id: 'buyer-id', name: 'Buyer', role: 'buyer' }));
  const logout = options.logout ?? (async () => undefined);
  const roles = load('src/features/auth/roles.ts');
  const { useSession, onSignOut } = load('src/features/auth/session-store.ts', {
    axios: { isAxiosError: (error) => Boolean(error?.isAxiosError) },
    zustand: { create: (init) => {
      state = init((update) => { state = { ...state, ...update }; }, () => state);
      return { getState: () => state };
    } },
    '@/lib/api-client': { setUnauthorizedHandler: (callback) => { handler = callback; } },
    '@/lib/secure-storage': secure,
    './api': { getProfile: profile, logout },
    './roles': roles,
  });
  return { state: () => useSession.getState(), secure, handler, onSignOut };
}

test('restoration handles storage failure, retry, missing token and verified roles', async () => {
  const native = nativeStore();
  let fail = true;
  native.module.getItemAsync = async (key) => {
    if (fail) throw new Error('native secret');
    return key === 'auth_token' ? 'test-token' : 'real-estate';
  };
  const s = session({ storage: storage(native) });
  await s.state().restore();
  assert.equal(s.state().status, 'restoring');
  assert.match(s.state().restoreError, /secure session storage/);
  assert.doesNotMatch(s.state().restoreError, /secret/);
  fail = false;
  await s.state().restore();
  assert.equal(s.state().status, 'signedIn');
  assert.equal(s.state().user.role, 'buyer');
  const empty = session();
  await empty.state().restore();
  assert.equal(empty.state().status, 'signedOut');
});

test('invalid/expired tokens sign out; server failure preserves token and offers retry', async () => {
  for (const status of [401, 503]) {
    const native = nativeStore();
    const secure = storage(native);
    await secure.saveSession('test-token', {}, 'property-care');
    const s = session({ storage: secure, profile: async () => { throw { isAxiosError: true, response: { status } }; } });
    await s.state().restore();
    assert.equal(s.state().status, status === 401 ? 'signedOut' : 'restoring');
    assert.equal(await secure.getToken(), status === 401 ? null : 'test-token');
    if (status === 503) assert.match(s.state().restoreError, /try again/);
  }
});

test('logout survives storage/cache failures and invalidates pending restoration', async () => {
  const native = nativeStore({ deleteItemAsync: async () => { throw new Error('native secret'); } });
  const secure = storage(native);
  await secure.saveSession('test-token', {}, 'real-estate');
  let finish;
  const s = session({ storage: secure, profile: () => new Promise((resolve) => { finish = resolve; }) });
  const restoring = s.state().restore();
  s.onSignOut(() => { throw new Error('cache failure'); });
  await new Promise((resolve) => setImmediate(resolve));
  await s.state().signOut(null, '/login');
  finish({ _id: 'buyer-id', role: 'buyer' });
  await restoring;
  assert.equal(s.state().status, 'signedOut');
  assert.equal(s.state().user, null);
  assert.equal(s.state().afterSignOut, '/login');
  assert.equal(await secure.getToken(), null);
  assert.doesNotMatch(s.state().notice, /secret/);
});

test('admin and unknown roles remain excluded', async () => {
  for (const role of ['admin', 'unknown']) {
    const secure = storage(nativeStore());
    await secure.saveSession('test-token', {}, 'real-estate');
    const s = session({ storage: secure, profile: async () => ({ _id: 'id', role }) });
    await s.state().restore();
    assert.equal(s.state().status, 'signedOut');
    await assert.rejects(s.state().signIn({ user: { role }, accessToken: 'test-token' }, 'real-estate'));
  }
});

test('logout cannot be reversed by an in-flight login persistence operation', async () => {
  const native = nativeStore(); const secure = storage(native);
  const save = secure.saveSession;
  let finish;
  secure.saveSession = async (...args) => {
    await new Promise((resolve) => { finish = resolve; });
    await save(...args);
  };
  const s = session({ storage: secure });
  const signingIn = s.state().signIn({ user: { id: 'buyer-id', name: 'Buyer', role: 'buyer' }, accessToken: 'test-token' }, 'real-estate');
  await s.state().signOut();
  finish();
  await assert.rejects(signingIn, /cancelled/);
  assert.equal(s.state().status, 'signedOut');
  assert.equal(await secure.getToken(), null);
});

// Small hook/element harness for deterministic failure transitions. This is not
// a substitute for Android rendering, gestures, or end-to-end navigation tests.
function hooks() {
  const slots = []; let cursor = 0; let effects = [];
  const api = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], (next) => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
    },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial }; },
    useEffect(effect, deps) {
      const i = cursor++; const previous = slots[i];
      if (!previous || deps.some((value, index) => value !== previous[index])) { effects.push(effect); slots[i] = deps; }
    },
  };
  return { api, render(fn, props) { cursor = 0; effects = []; const tree = fn(props); effects.forEach((effect) => effect()); return tree; } };
}
const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: 'Fragment' };
const native = new Proxy({ StyleSheet: { create: (styles) => styles } }, { get: (obj, key) => obj[key] ?? key });
const tokens = { colors: {}, fonts: {}, tw: {} };
function nodes(tree, predicate) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap((item) => nodes(item, predicate));
  return [...(predicate(tree) ? [tree] : []), ...Object.values(tree.props ?? {}).flatMap((value) => nodes(value, predicate))];
}

test('failed image recovers when URI changes, including returning to an earlier URI', () => {
  const h = hooks();
  const { RemoteImage } = load('src/components/marketplace/RemoteImage.tsx', {
    react: h.api, 'react/jsx-runtime': jsx, 'react-native': native,
    '@/lib/api-client': { mediaUrl: (uri) => uri }, '@/theme/tokens': tokens,
  });
  let tree = h.render(RemoteImage, { uri: 'a', style: {} });
  tree.props.onError();
  assert.equal(h.render(RemoteImage, { uri: 'a', style: {} }).type, 'View');
  assert.equal(h.render(RemoteImage, { uri: 'b', style: {} }).type, 'Image');
  h.render(RemoteImage, { uri: 'a', style: {} });
  assert.equal(h.render(RemoteImage, { uri: 'a', style: {} }).type, 'Image');
});

test('search route reset, filter/page keys and failed-query data remain consistent', () => {
  let params = { city: 'Lahore', page: '3' }; let captured;
  let result = { data: undefined, isPending: true, isError: false, refetch: async () => {} };
  const h = hooks();
  const helpers = load('src/features/marketplace/search.ts');
  const { default: Screen } = load('src/app/properties.tsx', {
    react: h.api, 'react/jsx-runtime': jsx, 'react-native': native,
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'expo-router': { useLocalSearchParams: () => params, useRouter: () => ({}) },
    '@tanstack/react-query': { useQuery: (options) => { captured = options; return result; } },
    'lucide-react-native': { ArrowLeft: 'ArrowLeft' },
    '@/components/marketplace/MarketplaceBrowse': {
      MarketplaceBrowseDock: 'MarketplaceBrowseDock',
      MarketplaceBrowseHeader: 'MarketplaceBrowseHeader',
    },
    '@/components/marketplace/PropertyListCard': { PropertyListCard: 'PropertyListCard' },
    '@/components/ui/SelectField': { SelectField: 'SelectField' },
    '@/components/marketplace/SiteFooter': { SiteFooter: 'SiteFooter' },
    '@/features/marketplace/api': { fetchPublicPropertiesPage: async () => {} },
    '@/features/marketplace/later': { laterHref: () => '/' },
    '@/features/navigation/corrections': { openHomeMaintenance: () => undefined },
    '@/features/buyer/routes': { savedSearchEditorHref: () => '/buyer' },
    '@/features/buyer/session': { currentBuyerSession: () => undefined },
    '@/features/marketplace/search': helpers,
    '@/lib/api-client': { getApiErrorMessage: () => 'Request failed' },
    '@/theme/marketplace': { marketplace: {} }, '@/theme/tokens': tokens,
  });
  const first = Screen();
  let tree = h.render(first.type, first.props);
  assert.equal(captured.queryKey[2].page, 3);
  assert.equal(captured.queryKey[2].city, 'Lahore');
  assert.equal(captured.placeholderData, undefined);
  result = { ...result, data: { properties: [{ id: 'old' }], pagination: { page: 3, totalPages: 5, total: 100 } }, isPending: false };
  tree = h.render(first.type, first.props);
  assert.equal(nodes(tree, (n) => n.type === 'FlatList')[0].props.data[0].id, 'old');
  // Clear is the actual screen action: filters/page change in one render.
  // Open filters first (they are collapsed initially).
  nodes(tree, (n) => n.props?.accessibilityState?.expanded === false)[0].props.onPress();
  tree = h.render(first.type, first.props);
  nodes(tree, (n) => n.props?.children?.props?.children === 'Clear Filters')[0].props.onPress();
  result = { ...result, data: undefined, isError: true, isPending: false };
  tree = h.render(first.type, first.props);
  assert.equal(captured.queryKey[2].page, 1);
  assert.equal(captured.queryKey[2].city, undefined);
  assert.equal(nodes(tree, (n) => n.type === 'FlatList')[0].props.data.length, 0);
  params = { city: 'Karachi', page: '2' };
  const second = Screen();
  assert.notEqual(first.key, second.key);
  // The keyed boundary provides new initial state before any child query.
  assert.equal(second.props.initial.city, 'Karachi');
  assert.equal(second.props.initialPage, 2);
});

test('query cache deduplicates equivalent keys and retains only same-query refresh data', async () => {
  const { QueryClient, QueryObserver } = require('@tanstack/react-query');
  const client = new QueryClient(); let calls = 0; let fail = false;
  const options = {
    queryKey: ['properties', 'search', { city: 'Lahore', page: 1 }],
    queryFn: async () => { calls++; if (fail) throw new Error('offline'); return { properties: [{ id: 'cached' }] }; },
    retry: false, staleTime: 60_000, gcTime: 0,
  };
  const observer = new QueryObserver(client, options);
  const unsubscribe = observer.subscribe(() => {});
  try {
    await observer.refetch();
    assert.equal(calls, 1);
    observer.setOptions({ ...options, queryKey: ['properties', 'search', { page: 1, city: 'Lahore' }] });
    assert.equal(calls, 1);
    fail = true;
    await observer.refetch();
    assert.equal(observer.getCurrentResult().isError, true);
    assert.equal(observer.getCurrentResult().data.properties[0].id, 'cached');
    observer.setOptions({ ...options, queryKey: ['properties', 'search', { city: 'Karachi', page: 1 }] });
    assert.equal(observer.getCurrentResult().data, undefined);
  } finally {
    unsubscribe(); client.clear();
  }
});

test('font failure renders system-font recovery and retry remounts the font loader', () => {
  const h = hooks(); const content = hooks(); let active = h; let fontResult = [false, null];
  const react = Object.fromEntries(Object.keys(h.api).map((name) => [name, (...args) => active.api[name](...args)]));
  const state = { status: 'signedOut', user: null, restore: async () => {}, signOut: async () => {} };
  const { default: Root } = load('src/app/_layout.tsx', {
    react, 'react/jsx-runtime': jsx, 'react-native': native,
    '@expo-google-fonts/plus-jakarta-sans': { useFonts: () => fontResult },
    'expo-router': { Stack: 'Stack' }, 'expo-status-bar': { StatusBar: 'StatusBar' },
    'react-native-safe-area-context': { SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' },
    '@tanstack/react-query': { QueryClientProvider: 'QueryClientProvider' },
    '@/components/ui/Button': { Button: 'Button' },
    '@/components/PushRuntime': { PushRuntime: 'PushRuntime' },
    '@/features/auth/session-store': { onSignOut: () => {}, useSession: (selector) => selector(state) },
    '@/lib/query-client': { queryClient: {} }, '@/theme/tokens': tokens,
    '../../assets/ghar-safar-logo.png': 'logo',
  });
  const boundary = h.render(Root);
  active = content;
  let tree = content.render(boundary.type, boundary.props);
  assert.equal(nodes(tree, (n) => n.type === 'ActivityIndicator').length, 1);
  fontResult = [false, new Error('font failure')];
  tree = content.render(boundary.type, boundary.props);
  assert.equal(nodes(tree, (n) => n.props?.accessibilityRole === 'alert').length, 1);
  nodes(tree, (n) => n.type === 'Pressable')[0].props.onPress();
  active = h;
  assert.notEqual(h.render(Root).key, boundary.key);
});
