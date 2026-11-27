const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { AxiosError } = require('axios');
const { QueryClient } = require('@tanstack/react-query');

const root = join(__dirname, '..');
const overview = { savedProperties: 0, activeSavedSearches: 2, totalInquiries: 31, unreadMessages: 4, receivedOffers: 5, newMatches: 6 };
const profile = {
  name: 'Sana Khan', email: 'sana@example.test', phone: '+923001234567',
  preferences: { preferredCity: 'Lahore', preferredLocations: ['Bahria Town, Sector C', 'DHA'], budgetMin: 300, budgetMax: 900, propertyTypes: ['Flat'], purposes: ['Sale'], notifications: { inApp: true, email: false } },
};
const buyer = (id) => ({ id, name: profile.name, email: profile.email, role: 'buyer', profileComplete: true });
const envelope = (data) => ({ success: true, statusCode: 200, data });

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

const compiled = new Map();
function loader(overrides = {}) {
  const modules = new Map();
  function load(filename) {
    if (modules.has(filename)) return modules.get(filename).exports;
    if (!compiled.has(filename)) {
      const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
        fileName: filename,
      });
      compiled.set(filename, new Function('exports', 'require', 'module', outputText));
    }
    const module = { exports: {} };
    modules.set(filename, module);
    compiled.get(filename)(module.exports, (id) => {
      if (Object.hasOwn(overrides, id)) return overrides[id];
      if (!id.startsWith('.') && !id.startsWith('@/')) return require(id);
      const path = id.startsWith('@/') ? join(root, 'src', id.slice(2)) : resolve(dirname(filename), id);
      return load(existsSync(`${path}.ts`) ? `${path}.ts` : `${path}.tsx`);
    }, module);
    return module.exports;
  }
  return (path) => load(join(root, path));
}

function harness(t, ui = {}) {
  const storage = new Map();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 60_000 } } });
  const load = loader({
    '@/config/env': { API_BASE_URL: 'https://example.test/api/v1', API_ORIGIN: 'https://example.test' },
    'expo-secure-store': {
      getItemAsync: async (key) => storage.get(key) ?? null,
      setItemAsync: async (key, value) => { storage.set(key, value); },
      deleteItemAsync: async (key) => { storage.delete(key); },
    },
    ...ui,
  });
  const { apiClient } = load('src/lib/api-client.ts');
  const { useSession, onSignOut } = load('src/features/auth/session-store.ts');
  const { currentBuyerSession } = load('src/features/buyer/session.ts');
  const operations = load('src/features/buyer/queries.ts');
  const unsubscribe = onSignOut(() => client.removeQueries({ predicate: (query) => query.queryKey[0] === 'private' }));
  t.after(() => { unsubscribe(); client.clear(); });

  async function signIn(id) {
    await useSession.getState().signIn({ user: buyer(id), accessToken: `mock-${id}` }, 'real-estate');
    return currentBuyerSession();
  }

  function respond(handler) {
    const requests = [];
    apiClient.defaults.adapter = async (config) => {
      const request = { method: config.method, path: config.url, body: config.data && JSON.parse(config.data), authorization: config.headers.get('Authorization'), signal: config.signal };
      requests.push(request);
      const data = await handler(request);
      return { config, data: envelope(data), status: 200, statusText: 'OK', headers: {} };
    };
    return requests;
  }

  return { client, load, useSession, currentBuyerSession, signIn, respond, ...operations };
}

test('overview, profile and notification preferences use bearer GETs and account-scoped private keys', async (t) => {
  const h = harness(t);
  const session = await h.signIn('buyer-a');
  const requests = h.respond(({ path }) => ({ '/buyer/overview': overview, '/buyer/profile': profile, '/buyer/preferences/notifications': profile.preferences.notifications })[path]);
  const queries = h.buyerQueries(session);
  assert.deepEqual(await Promise.all(Object.values(queries).map((options) => h.client.fetchQuery(options))), [overview, profile, profile.preferences.notifications]);
  assert.deepEqual(requests.map(({ method, path, authorization }) => [method, path, authorization]), [
    ['get', '/buyer/overview', 'Bearer mock-buyer-a'], ['get', '/buyer/profile', 'Bearer mock-buyer-a'],
    ['get', '/buyer/preferences/notifications', 'Bearer mock-buyer-a'],
  ]);
  for (const query of Object.values(queries)) assert.deepEqual(query.queryKey.slice(0, 3), ['private', 'buyer', 'buyer-a']);

  const second = await h.signIn('buyer-b');
  assert.equal(h.client.getQueryData(h.buyerQueries(second).profile.queryKey), undefined);
  assert.notDeepEqual(h.buyerQueries(second).profile.queryKey, queries.profile.queryKey);
});

test('malformed overview fails without fabricating a missing count', async (t) => {
  const h = harness(t);
  const session = await h.signIn('buyer-a');
  h.respond(() => ({ ...overview, newMatches: undefined }));
  const query = h.buyerQueries(session).overview;
  await assert.rejects(h.client.fetchQuery(query), /overview response was incomplete/);
  assert.equal(h.client.getQueryData(query.queryKey), undefined);
});

test('profile form shows initial values, accepts supported changes and preserves unrelated data', () => {
  const { profileFormFrom, buildProfilePatch, PROPERTY_TYPES, PURPOSES } = loader()('src/features/buyer/profile-form.ts');
  const current = profileFormFrom(profile);
  assert.deepEqual(current, {
    name: profile.name, phone: profile.phone, email: profile.email, preferredCity: 'Lahore',
    preferredLocations: 'Bahria Town, Sector C\nDHA', budgetMin: '300', budgetMax: '900', propertyTypes: ['Flat'], purposes: ['Sale'],
  });
  assert.deepEqual(PROPERTY_TYPES, ['House', 'Flat', 'Upper Portion', 'Lower Portion', 'Plot', 'Commercial']);
  assert.deepEqual(PURPOSES, ['Sale', 'Rent']);
  assert.deepEqual(buildProfilePatch(current, current), { patch: {}, errors: {} });
  assert.deepEqual(buildProfilePatch(current, { ...current, preferredCity: ' Karachi ', budgetMax: '1050.75', purposes: [] }), {
    patch: { preferences: { preferredCity: 'Karachi', budgetMax: 1050.75, purposes: [] } }, errors: {},
  });
  const empty = profileFormFrom({ ...profile, phone: null, preferences: undefined });
  assert.equal(empty.phone, '');
  assert.equal(empty.budgetMin, '');
  assert.deepEqual(buildProfilePatch(empty, { ...empty, name: 'Sana Malik' }), { patch: { name: 'Sana Malik' }, errors: {} });
});

test('profile validation rejects invalid identity and budget inputs and unsupported clearing', () => {
  const { profileFormFrom, buildProfilePatch } = loader()('src/features/buyer/profile-form.ts');
  const current = profileFormFrom(profile);
  const invalid = buildProfilePatch(current, { ...current, email: 'sana@', phone: '0300-0000', budgetMin: '901' });
  assert.match(invalid.errors.email, /valid email/);
  assert.match(invalid.errors.phone, /10 to 15 digits/);
  assert.match(invalid.errors.budgetMin, /at most/);
  const cleared = buildProfilePatch(current, { ...current, phone: '', budgetMin: '' });
  assert.match(cleared.errors.phone, /replacement/);
  assert.match(cleared.errors.budgetMin, /replacement/);
  assert.deepEqual(cleared.patch, {});
  assert.match(buildProfilePatch(current, { ...current, budgetMax: '-1' }).errors.budgetMax, /non-negative/);
});

test('successful profile PATCH updates dashboard identity and invalidates the private profile and overview', async (t) => {
  const h = harness(t);
  const session = await h.signIn('buyer-a');
  const queries = h.buyerQueries(session);
  const originalIdentity = h.useSession.getState().user;
  h.client.setQueryData(queries.profile.queryKey, profile);
  h.client.setQueryData(queries.overview.queryKey, overview);
  const saved = { ...profile, name: 'Sana Malik', email: 'new@example.test' };
  const requests = h.respond(() => saved);
  const patch = { name: 'Sana Malik', email: 'NEW@example.test' };
  await h.saveBuyerProfile(h.client, session, patch);
  assert.deepEqual(requests.map(({ method, path, body }) => [method, path, body]), [['patch', '/buyer/profile', patch]]);
  assert.deepEqual(h.client.getQueryData(queries.profile.queryKey), saved);
  assert.equal(h.client.getQueryState(queries.profile.queryKey).isInvalidated, true);
  assert.equal(h.client.getQueryState(queries.overview.queryKey).isInvalidated, true);
  assert.deepEqual(h.useSession.getState().user, { ...originalIdentity, name: saved.name, email: saved.email });
  assert.equal(h.currentBuyerSession(), session);
});

test('notification PATCH sends only requested booleans and a failed save retains the last confirmed preferences', async (t) => {
  const h = harness(t);
  const session = await h.signIn('buyer-a');
  const key = h.buyerQueries(session).notifications.queryKey;
  const saved = { inApp: false, email: true };
  const requests = h.respond(({ body }) => {
    if (body.email === false) throw new AxiosError('400', 'ERR_BAD_REQUEST', undefined, undefined, { status: 400, data: { message: ['email must be a boolean value'] } });
    return saved;
  });
  await h.saveBuyerNotificationPreferences(h.client, session, saved);
  assert.deepEqual(h.client.getQueryData(key), saved);
  await assert.rejects(h.saveBuyerNotificationPreferences(h.client, session, { email: false }), (error) => {
    return h.load('src/lib/api-client.ts').getApiErrorMessage(error) === 'email must be a boolean value';
  });
  assert.deepEqual(h.client.getQueryData(key), saved);
  assert.deepEqual(requests.map(({ method, path, body }) => [method, path, body]), [
    ['patch', '/buyer/preferences/notifications', saved], ['patch', '/buyer/preferences/notifications', { email: false }],
  ]);
});

test('sign-out aborts in-flight reads and saves, and a new account receives only its own data', async (t) => {
  const h = harness(t);
  const first = await h.signIn('buyer-a');
  const pending = deferred();
  const bothStarted = deferred();
  const requests = h.respond(({ authorization }) => {
    if (authorization === 'Bearer mock-buyer-b') return { ...profile, name: 'Buyer B' };
    if (requests.length === 2) bothStarted.resolve();
    return pending.promise;
  });
  const query = h.buyerQueries(first).profile;
  const reading = h.client.fetchQuery(query).catch((error) => error);
  const saving = h.saveBuyerProfile(h.client, first, { name: 'Late result' }).catch((error) => error);
  await bothStarted.promise;
  await h.useSession.getState().signOut();
  const second = await h.signIn('buyer-b');
  pending.resolve({ ...profile, name: 'Late result' });
  assert.ok(await reading instanceof Error);
  assert.ok(await saving instanceof Error);
  assert.ok(requests.slice(0, 2).every(({ signal }) => signal.aborted));
  assert.equal(h.client.getQueryData(query.queryKey), undefined);
  assert.equal(h.useSession.getState().user.id, 'buyer-b');
  assert.equal(h.useSession.getState().user.name, buyer('buyer-b').name);
  assert.equal((await h.client.fetchQuery(h.buyerQueries(second).profile)).name, 'Buyer B');
  await h.useSession.getState().signOut();
  const firstAgain = await h.signIn('buyer-a');
  assert.notDeepEqual(h.buyerQueries(firstAgain).profile.queryKey, query.queryKey);
});

test('expired buyer session follows the existing 401 re-verification flow', async (t) => {
  const h = harness(t);
  const session = await h.signIn('buyer-a');
  const requests = h.respond(() => { throw new AxiosError('401', 'ERR_BAD_REQUEST', undefined, undefined, { status: 401, data: { message: 'Unauthorized' } }); });
  // Attach the request config as React Native's Axios adapter normally does.
  const api = h.load('src/lib/api-client.ts').apiClient;
  const respond = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    try { return await respond(config); } catch (error) { error.config = config; throw error; }
  };
  const signedOut = deferred();
  const unsubscribe = h.useSession.subscribe(({ status }) => { if (status === 'signedOut') signedOut.resolve(); });
  t.after(unsubscribe);
  await assert.rejects(h.client.fetchQuery(h.buyerQueries(session).overview));
  await signedOut.promise;
  assert.deepEqual(requests.map(({ path }) => path), ['/buyer/overview', '/users/profile']);
  assert.equal(h.currentBuyerSession(), undefined);
  assert.equal(h.useSession.getState().status, 'signedOut');
});

const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: 'Fragment' };
const native = new Proxy({ StyleSheet: { create: (styles) => styles }, Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 400, fontScale: 1 }) }, { get: (object, key) => object[key] ?? key });
const icons = new Proxy({}, { get: (_object, name) => name });

function nodes(tree, predicate) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap((node) => nodes(node, predicate));
  if (!tree.props) return [];
  return [...(predicate(tree) ? [tree] : []), ...Object.values(tree.props).flatMap((value) => nodes(value, predicate))];
}

const uiModules = {
  '@/components/buyer/BuyerNotificationEntry': { BuyerNotificationEntry: 'BuyerNotificationEntry' },
  'react/jsx-runtime': jsx,
  'react-native': native,
  'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
  'lucide-react-native': icons,
  '@/components/ui/Button': { Button: 'Button' },
  '@/components/ui/Field': { Field: 'Field' },
  '@/components/ui/Notice': { Notice: 'Notice' },
  '@/components/marketplace/QueryStates': { QueryError: 'QueryError', QueryLoading: 'QueryLoading', RefreshWarning: 'RefreshWarning' },
};

test('dashboard renders all six server counts, independent failures, retries and pull-to-refresh', () => {
  let overviewRetries = 0;
  let profileRetries = 0;
  const overviewQuery = { refetch: () => { overviewRetries++; } };
  const profileQuery = { refetch: () => { profileRetries++; } };
  const load = loader({ ...uiModules, '@tanstack/react-query': { queryOptions: (options) => options, useQuery: (options) => options.queryKey.at(-1) === 'overview' ? overviewQuery : profileQuery },
    '@/features/auth/session-store': { useSession: { getState: () => ({}), subscribe: () => {} } }, '@/config/env': {}, 'expo-secure-store': {},
  });
  const { BuyerDashboard } = load('src/components/buyer/BuyerDashboard.tsx');
  const render = () => BuyerDashboard({ session: { accountId: 'buyer-a', version: 1 }, name: 'Sana', onSignOut() {}, onProfile() {} });
  assert.deepEqual(nodes(render(), (node) => node.type === 'QueryLoading').map((node) => node.props.label), ['Loading your overview…', 'Loading your profile…']);
  Object.assign(overviewQuery, { data: overview, isRefetching: true });
  Object.assign(profileQuery, { isError: true, error: new Error('Profile temporarily unavailable') });
  const partial = render();
  assert.deepEqual(nodes(partial, (node) => node.props.accessible).map((node) => node.props.accessibilityLabel), [
    'Saved properties, 0', 'Active saved searches, 2', 'Total inquiries, 31', 'Unread messages, 4', 'Received offers, 5', 'New matches, 6',
  ]);
  const profileError = nodes(partial, (node) => node.type === 'QueryError')[0];
  assert.equal(profileError.props.message, 'Profile temporarily unavailable');
  profileError.props.onRetry();
  const refresh = nodes(partial, (node) => node.type === 'RefreshControl')[0];
  assert.equal(refresh.props.refreshing, true);
  refresh.props.onRefresh();
  assert.deepEqual([overviewRetries, profileRetries], [1, 2]);
  Object.assign(overviewQuery, { data: undefined, isError: true, error: new Error('Overview temporarily unavailable') });
  Object.assign(profileQuery, { data: { ...profile, preferences: undefined }, isError: false });
  const inverse = render();
  assert.ok(nodes(inverse, (node) => node.props.children === 'Preferred location not set').length);
  const overviewError = nodes(inverse, (node) => node.type === 'QueryError')[0];
  assert.equal(overviewError.props.message, 'Overview temporarily unavailable');
  overviewError.props.onRetry();
  assert.equal(overviewRetries, 2);
});

function formHooks() {
  const state = [];
  let cursor = 0;
  return {
    module: {
      useState(initial) {
        const slot = cursor++;
        if (!(slot in state)) state[slot] = initial;
        return [state[slot], (update) => { state[slot] = typeof update === 'function' ? update(state[slot]) : update; }];
      },
      useRef(initial) { const slot = cursor++; return state[slot] ??= { current: initial }; },
    },
    render({ type, props }) { cursor = 0; return type(props); },
  };
}

test('profile screen keeps edits on server validation errors and blocks a second save while pending', async () => {
  const hooks = formHooks();
  const pending = deferred();
  const writes = [];
  const session = { accountId: 'buyer-a', version: 1 };
  const query = { data: profile, refetch() {} };
  const load = loader({
    ...uiModules, react: hooks.module,
    '@tanstack/react-query': { useQuery: (key) => key === 'profile' ? query : { refetch() {} }, useQueryClient: () => ({}) },
    '@/features/buyer/queries': {
      buyerQueries: () => ({ profile: 'profile', notifications: 'notifications' }),
      saveBuyerProfile: async (_client, _session, patch) => {
        writes.push(patch);
        if (writes.length === 1) {
          await pending.promise;
          throw new AxiosError('400', 'ERR_BAD_REQUEST', undefined, undefined, { status: 400, data: { message: ['This email address is already in use.'] } });
        }
        query.data = { ...profile, ...patch };
      },
    },
    '@/features/buyer/session': { isCurrentBuyerSession: () => true }, '@/config/env': {}, 'expo-secure-store': {},
  });
  const { BuyerProfileScreen } = load('src/components/buyer/BuyerProfileScreen.tsx');
  const render = () => hooks.render(nodes(BuyerProfileScreen({ session, onBack() {} }), (node) => node.type?.name === 'ProfileFormSection')[0]);
  const email = () => nodes(render(), (node) => node.type === 'Field' && node.props.label === 'Email')[0].props;
  const save = () => nodes(render(), (node) => node.type === 'Button' && node.props.label === 'Save profile')[0].props;
  const notices = () => nodes(render(), (node) => node.type === 'Notice').map((node) => node.props);
  assert.equal(email().value, profile.email);
  email().onChangeText('taken@example.test');
  const handler = save().onPress;
  handler();
  handler();
  assert.equal(save().loading, true);
  assert.deepEqual(notices(), []);
  assert.deepEqual(writes, [{ email: 'taken@example.test' }]);
  pending.resolve();
  await new Promise(setImmediate);
  assert.equal(email().value, 'taken@example.test');
  assert.equal(save().loading, false);
  assert.deepEqual(notices(), [{ tone: 'error', children: 'This email address is already in use.' }]);
  email().onChangeText('available@example.test');
  save().onPress();
  await new Promise(setImmediate);
  assert.equal(email().value, 'available@example.test');
  assert.equal(save().disabled, true);
  assert.deepEqual(notices(), [{ tone: 'success', children: 'Profile saved.' }]);
});

test('notification form restores the server switches after a failed save', async () => {
  const hooks = formHooks();
  const session = { accountId: 'buyer-a', version: 1 };
  const writes = [];
  const query = { data: { inApp: true, email: false }, refetch() {} };
  const load = loader({
    ...uiModules, react: hooks.module,
    '@tanstack/react-query': { useQuery: (key) => key === 'notifications' ? query : { refetch() {} }, useQueryClient: () => ({}) },
    '@/features/buyer/queries': {
      buyerQueries: () => ({ profile: 'profile', notifications: 'notifications' }),
      saveBuyerNotificationPreferences: async (_client, _session, patch) => {
        writes.push(patch);
        if (writes.length === 1) throw new Error('Could not save preferences');
        query.data = { ...query.data, ...patch };
      },
    },
    '@/features/buyer/session': { isCurrentBuyerSession: () => true }, '@/config/env': {}, 'expo-secure-store': {},
  });
  const { BuyerProfileScreen } = load('src/components/buyer/BuyerProfileScreen.tsx');
  const render = () => hooks.render(nodes(BuyerProfileScreen({ session, onBack() {} }), (node) => node.type?.name === 'NotificationForm')[0]);
  const switches = () => nodes(render(), (node) => node.type === 'Switch').map((node) => node.props);
  const values = () => switches().map((item) => item.value);
  const submit = async () => {
    nodes(render(), (node) => node.type === 'Button')[0].props.onPress();
    await new Promise(setImmediate);
  };
  assert.deepEqual(values(), [true, false]);
  switches()[0].onValueChange(false);
  switches()[1].onValueChange(true);
  await submit();
  assert.deepEqual(writes, [{ inApp: false, email: true }]);
  assert.deepEqual(values(), [true, false]);
  assert.equal(nodes(render(), (node) => node.type === 'Notice')[0].props.tone, 'error');
  switches()[1].onValueChange(true);
  await submit();
  assert.deepEqual(writes[1], { email: true });
  assert.deepEqual(values(), [true, true]);
  assert.equal(nodes(render(), (node) => node.type === 'Notice')[0].props.tone, 'success');
});
