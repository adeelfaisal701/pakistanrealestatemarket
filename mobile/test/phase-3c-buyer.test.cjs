const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { MutationObserver, QueryClient } = require('@tanstack/react-query');

const root = join(__dirname, '..');
const propertyId = '507f1f77bcf86cd799439011';
const secondId = '507f1f77bcf86cd799439012';
const searchId = '507f1f77bcf86cd799439013';
const listing = { _id: propertyId, id: propertyId, title: 'Garden House', description: 'A listing', purpose: 'Sale', propertyType: 'House', price: 350, areaSize: 5, areaUnit: 'Marla', location: { city: 'Lahore', area: 'Bahria Town' }, images: ['/image.jpg'], status: 'published' };
const second = { ...listing, _id: secondId, id: secondId, title: 'Second House', price: 200 };
const savedItem = (property) => ({ propertyId: property._id, savedAt: '2026-11-18T05:00:00.000Z', property });
const searches = [{ id: searchId, name: 'My search', filters: { city: 'Lahore' }, frequency: 'instant', alertsEnabled: true, matchCount: 2 }];

function deferred() {
  let resolve;
  const promise = new Promise((complete) => { resolve = complete; });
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
      if (/\.(png|jpg)$/.test(id)) return id;
      if (!id.startsWith('.') && !id.startsWith('@/')) return require(id);
      const path = id.startsWith('@/') ? join(root, 'src', id.slice(2)) : resolve(dirname(filename), id);
      return load(existsSync(`${path}.ts`) ? `${path}.ts` : `${path}.tsx`);
    }, module);
    return module.exports;
  }
  return (path) => load(join(root, path));
}

function harness(t, handler) {
  const requests = [];
  const storage = new Map();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 60_000 } } });
  const load = loader({
    '@/config/env': { API_BASE_URL: 'https://example.test/api/v1', API_ORIGIN: 'https://example.test' },
    'expo-secure-store': {
      getItemAsync: async (key) => storage.get(key) ?? null,
      setItemAsync: async (key, value) => { storage.set(key, value); },
      deleteItemAsync: async (key) => { storage.delete(key); },
    },
  });
  const { apiClient } = load('src/lib/api-client.ts');
  const { useSession, onSignOut } = load('src/features/auth/session-store.ts');
  const { currentBuyerSession } = load('src/features/buyer/session.ts');
  const unsubscribe = onSignOut(() => client.removeQueries({ predicate: (query) => query.queryKey[0] === 'private' }));
  t.after(() => { unsubscribe(); client.clear(); });
  apiClient.defaults.adapter = async (config) => {
    const request = { method: config.method, url: config.url, params: config.params, body: config.data && JSON.parse(config.data), signal: config.signal, auth: config.headers.get('Authorization') };
    if (request.url === '/auth/logout') {
      return { config, data: { success: true, data: {} }, status: 200, statusText: 'OK', headers: {} };
    }
    requests.push(request);
    return { config, data: { success: true, data: await handler(request) }, status: 200, statusText: 'OK', headers: {} };
  };
  async function signIn(id = 'buyer-a') {
    await useSession.getState().signIn({ user: { id, name: id, role: 'buyer', email: `${id}@example.test` }, accessToken: `mock-${id}` }, 'real-estate');
    return currentBuyerSession();
  }
  return {
    client, load, requests, signIn, useSession, currentBuyerSession,
    ...load('src/features/buyer/saved-queries.ts'), ...load('src/features/buyer/queries.ts'),
  };
}

test('saved properties load the requested server sort, including an empty unpaged response', async (t) => {
  const h = harness(t, ({ params }) => {
    const items = params.sort === 'recent' ? [] : params.sort === 'price_asc' ? [second, listing] : [listing, second];
    return { items: items.map(savedItem), total: items.length };
  });
  const session = await h.signIn();
  const sorts = ['recent', 'price_asc', 'price_desc'];
  const data = await Promise.all(sorts.map((sort) => h.client.fetchQuery(h.savedPropertiesQuery(session, sort))));
  assert.deepEqual(data[0], { items: [], total: 0 });
  assert.deepEqual(data[1].items.map((item) => item.property.price), [200, 350]);
  assert.deepEqual(data[2].items.map((item) => item.property.id), [propertyId, secondId]);
  assert.deepEqual(h.requests.map(({ url, params, auth }) => [url, params, auth]), sorts.map((sort) => ['/buyer/saved-properties', { sort }, 'Bearer mock-buyer-a']));
});

test('confirmed removal updates every cached sort and the shared ID set without touching profile or public queries', async (t) => {
  const h = harness(t, ({ method, url }) => {
    if (method === 'delete') return { deleted: true, propertyId };
    if (url.endsWith('/ids')) return [propertyId, secondId];
    return { items: [savedItem(listing), savedItem(second)], total: 2 };
  });
  const session = await h.signIn();
  const idsKey = h.savedPropertyIdsQuery(session).queryKey;
  const sorts = ['recent', 'price_asc', 'price_desc'].map((sort) => h.savedPropertiesQuery(session, sort));
  await Promise.all([h.savedPropertyIdsQuery(session), ...sorts].map((options) => h.client.fetchQuery(options)));
  const overviewKey = h.buyerQueries(session).overview.queryKey;
  const profileKey = h.buyerQueries(session).profile.queryKey;
  const recKey = h.recommendationsQuery(session).queryKey;
  for (const key of [overviewKey, profileKey, recKey, ['properties', 'search']]) h.client.setQueryData(key, { cached: true });
  await h.changeSavedProperty(h.client, session, propertyId, false);
  assert.equal(h.requests.at(-1).url, `/buyer/saved-properties/${propertyId}`);
  assert.deepEqual(h.client.getQueryData(idsKey), [secondId]);
  for (const { queryKey } of sorts) {
    const page = h.client.getQueryData(queryKey);
    assert.deepEqual(page.items.map((item) => item.propertyId), [secondId]);
    assert.equal(page.total, 1);
  }
  assert.equal(h.client.getQueryState(overviewKey).isInvalidated, true);
  assert.equal(h.client.getQueryState(recKey).isInvalidated, true);
  assert.equal(h.client.getQueryState(profileKey).isInvalidated, false);
  assert.equal(h.client.getQueryState(['properties', 'search']).isInvalidated, false);
});

test('failed removal preserves saved state and successful saving uses the property ID payload', async (t) => {
  const h = harness(t, ({ method }) => {
    if (method === 'delete') throw new Error('Delete rejected');
    if (method === 'post') return { id: 'link', propertyId: secondId, property: second };
    return [propertyId];
  });
  const session = await h.signIn();
  const ids = h.savedPropertyIdsQuery(session);
  const list = h.savedPropertiesQuery(session, 'recent');
  await h.client.fetchQuery(ids);
  h.client.setQueryData(list.queryKey, { items: [savedItem(listing)], total: 1 });
  await assert.rejects(h.changeSavedProperty(h.client, session, propertyId, false), /Delete rejected/);
  assert.deepEqual(h.client.getQueryData(ids.queryKey), [propertyId]);
  assert.equal(h.client.getQueryData(list.queryKey).total, 1);
  assert.equal(h.client.getQueryState(list.queryKey).isInvalidated, false);
  await h.changeSavedProperty(h.client, session, secondId, true);
  assert.deepEqual(h.requests.at(-1).body, { propertyId: secondId });
  assert.equal(h.requests.at(-1).url, '/buyer/saved-properties');
  assert.deepEqual(h.client.getQueryData(ids.queryKey), [propertyId, secondId]);
  assert.equal(h.client.getQueryState(list.queryKey).isInvalidated, true);
});

test('saved-search GET, create, edit and delete use the existing routes and only supported fields', async (t) => {
  const newer = { ...searches[0], id: secondId, name: 'New', filters: { city: 'Multan' }, frequency: 'weekly' };
  const edited = { ...newer, name: 'Edited', filters: {}, frequency: 'off', alertsEnabled: false };
  const h = harness(t, ({ method }) => ({ get: searches, post: newer, patch: edited, delete: { id: newer.id, deleted: true } })[method]);
  const session = await h.signIn();
  const query = h.savedSearchesQuery(session);
  assert.deepEqual(await h.client.fetchQuery(query), searches);
  await h.changeSavedSearch(h.client, session, { action: 'create', input: { name: 'New', filters: { city: 'Multan', feature: 'rooms:kitchens' }, frequency: 'weekly' } });
  assert.deepEqual(h.client.getQueryData(query.queryKey), [newer, ...searches]);
  await h.changeSavedSearch(h.client, session, { action: 'update', id: newer.id, patch: { name: 'Edited', filters: { feature: 'rooms:kitchens' }, frequency: 'off', alertsEnabled: false } });
  assert.deepEqual(h.client.getQueryData(query.queryKey), [edited, ...searches]);
  await h.changeSavedSearch(h.client, session, { action: 'delete', id: newer.id });
  assert.deepEqual(h.client.getQueryData(query.queryKey), searches);
  assert.deepEqual(h.requests.map(({ method, url, body }) => [method, url, body]), [
    ['get', '/buyer/saved-searches', undefined],
    ['post', '/buyer/saved-searches', { name: 'New', filters: { city: 'Multan' }, frequency: 'weekly' }],
    ['patch', `/buyer/saved-searches/${newer.id}`, { name: 'Edited', filters: {}, frequency: 'off', alertsEnabled: false }],
    ['delete', `/buyer/saved-searches/${newer.id}`, undefined],
  ]);
});

test('saved filters validate DTO boundaries, retain zero, support clearing and open the existing discovery model', () => {
  const load = loader();
  const { prepareSavedSearch, savedSearchHref } = load('src/features/buyer/saved-search.ts');
  const { fieldsFromParams, toQueryParams } = load('src/features/marketplace/search.ts');
  const filters = { city: ' Lahore ', area: 'Bahria Town', purpose: 'Sale', propertyType: 'Flat', minPrice: '0', maxPrice: '850.35', minArea: '0', maxArea: '5.50', areaUnit: 'Marla', bedrooms: '0' };
  const draft = { name: ' Garden ', filters: { ...filters, feature: 'rooms:kitchens' }, frequency: 'daily', alertsEnabled: true };
  const created = prepareSavedSearch(draft);
  assert.deepEqual(created.create, { name: 'Garden', filters: { ...filters, city: 'Lahore' }, frequency: 'daily' });
  const href = savedSearchHref(draft.filters, 3);
  assert.equal(href.pathname, '/buyer');
  assert.equal(href.params.buyerSession, '3');
  assert.equal(href.params.view, 'search-matches');
  assert.equal(Object.hasOwn(href.params, 'feature'), false);
  assert.deepEqual(toQueryParams(fieldsFromParams(href.params), 1), {
    city: 'Lahore', area: 'Bahria Town', purpose: 'Sale', propertyType: 'Flat', minPrice: 0, maxPrice: 850.35,
    minArea: 0, maxArea: 5.5, areaUnit: 'Marla', bedrooms: 0, page: 1, limit: 20, sortBy: 'newest', feature: undefined,
  });
  const original = searches[0];
  assert.deepEqual(prepareSavedSearch({ ...original, frequency: 'off', filters: { city: ' ' } }, original).patch,
    { filters: {}, frequency: 'off', alertsEnabled: false });
  assert.deepEqual(prepareSavedSearch({ ...original, name: 'Renamed' }, original).patch, { name: 'Renamed' });
  const invalid = prepareSavedSearch({ ...draft, name: ' ', frequency: 'hourly', filters: { city: 'a'.repeat(101), bedrooms: '101', minPrice: '8', maxPrice: '7', minArea: '-1', maxArea: '2.005', propertyType: 'Apartment', purpose: 'Buy', areaUnit: 'sqft' } });
  assert.deepEqual(Object.keys(invalid.errors).sort(), ['name', 'frequency', 'city', 'bedrooms', 'maxPrice', 'minArea', 'maxArea', 'propertyType', 'purpose', 'areaUnit'].sort());
  assert.equal(invalid.create, undefined);
});

test('recommendations preserve ranking, deduplicate and honor the server personalized flag', async (t) => {
  let personalized = true;
  const h = harness(t, () => personalized ? { items: [listing, second, listing], personalized } : { items: [], personalized });
  const session = await h.signIn();
  const query = h.recommendationsQuery(session);
  const result = await h.client.fetchQuery(query);
  assert.equal(result.personalized, true);
  assert.deepEqual(result.items.map((item) => item.id), [propertyId, secondId]);
  assert.deepEqual(h.load('src/features/marketplace/routes.ts').propertyHref(result.items[0].id, result.items[0].title), { pathname: '/property/[id]', params: { id: propertyId, title: listing.title } });
  personalized = false;
  await h.client.invalidateQueries({ queryKey: query.queryKey });
  assert.deepEqual(await h.client.fetchQuery(query), { items: [], personalized: false });
  assert.ok(h.requests.every(({ method, url }) => method === 'get' && url === '/buyer/recommendations'));
});

test('a confirmed save cancels an older recommendation read and makes the next read eligible to refresh', async (t) => {
  const started = deferred();
  const pending = deferred();
  let saved = false;
  const h = harness(t, ({ method }) => {
    if (method === 'post') { saved = true; return { id: 'saved', propertyId, property: listing }; }
    if (saved) return { items: [second], personalized: false };
    started.resolve();
    return pending.promise;
  });
  const session = await h.signIn();
  const query = h.recommendationsQuery(session);
  const reading = h.client.fetchQuery(query).catch((error) => error);
  await started.promise;
  await h.changeSavedProperty(h.client, session, propertyId, true);
  assert.equal(h.requests[0].signal.aborted, true);
  pending.resolve({ items: [listing, second], personalized: false });
  assert.ok(await reading instanceof Error);
  assert.deepEqual((await h.client.fetchQuery(query)).items.map((item) => item.id), [secondId]);
});

test('account switch aborts late saved reads and writes and isolates each private cache', async (t) => {
  const pending = deferred();
  const started = deferred();
  let count = 0;
  const h = harness(t, ({ auth }) => {
    if (auth === 'Bearer mock-buyer-b') return [{ ...searches[0], name: 'Buyer B search' }];
    if (++count === 2) started.resolve();
    return pending.promise;
  });
  const a = await h.signIn();
  const queries = [h.savedPropertiesQuery(a, 'recent'), h.savedPropertyIdsQuery(a), h.savedSearchesQuery(a), h.recommendationsQuery(a)];
  assert.ok(queries.every(({ queryKey }) => queryKey.slice(0, 4).join('/') === `private/buyer/buyer-a/${a.version}`));
  h.client.setQueryData(queries[1].queryKey, [propertyId]);
  const reading = h.client.fetchQuery(queries[2]).catch((error) => error);
  const writing = h.changeSavedProperty(h.client, a, propertyId, false).catch((error) => error);
  await started.promise;
  await h.useSession.getState().signOut();
  const b = await h.signIn('buyer-b');
  const bSearches = h.savedSearchesQuery(b);
  assert.equal(h.client.getQueryData(bSearches.queryKey), undefined);
  pending.resolve(searches);
  assert.ok(await reading instanceof Error);
  assert.ok(await writing instanceof Error);
  assert.ok(h.requests.every(({ signal }) => signal.aborted));
  assert.ok(queries.every(({ queryKey }) => h.client.getQueryState(queryKey) === undefined));
  assert.equal((await h.client.fetchQuery(bSearches))[0].name, 'Buyer B search');
  await h.useSession.getState().signOut();
  const again = await h.signIn();
  assert.notDeepEqual(h.savedSearchesQuery(again).queryKey, queries[2].queryKey);
});

test('approved marketplace prefill leaves the rest of the protected screen unchanged', () => {
  const { createHash } = require('node:crypto');
  const source = readFileSync(join(root, 'src/app/properties.tsx'), 'utf8');
  const original = source
    .replace(/import \{ savedSearchEditorHref \} from '@\/features\/buyer\/routes';\r?\n/, '')
    .replace(/import \{ currentBuyerSession \} from '@\/features\/buyer\/session';\r?\n/, '')
    .replace(/onPress=\{\(\) => \{\r?\n          const session = currentBuyerSession\(\);[\s\S]*?\}\} style=\{styles.saveSearch\}/, "onPress={() => router.push(laterHref('save-search'))} style={styles.saveSearch}");
  assert.notEqual(original, source);
  assert.equal(createHash('sha256').update(original).digest('hex'), '71cc0dadbae5fd4cae1f80862fd1314ef1a2a38b31ee1590dccfa4138a3747ad');
});

test('prefill accepts only DTO criteria, preserving numeric strings and zero without inventing defaults', () => {
  const { searchPrefill } = loader()('src/features/buyer/search-prefill.ts');
  const filters = { city: ' Lahore ', area: 'Bahria', purpose: 'Sale', propertyType: 'Flat', minPrice: '0', maxPrice: '100.50', minArea: '0', maxArea: '5', areaUnit: 'Marla', bedrooms: '0' };
  assert.deepEqual(searchPrefill({ ...filters, feature: 'rooms:kitchens', sortBy: 'newest', page: '2' }), { ...filters, city: 'Lahore' });
  assert.deepEqual(searchPrefill({ city: null, area: undefined, minPrice: '', maxPrice: '-1', minArea: '1.234', maxArea: 'NaN', bedrooms: '101', purpose: 'Other', propertyType: 'Apartment', areaUnit: 'acres', feature: 'x' }), {});
  assert.deepEqual(searchPrefill({ city: ['Lahore'], minPrice: 0, bedrooms: '1.5', area: 'x'.repeat(101) }), {});
  assert.deepEqual(searchPrefill({ minPrice: '9', maxPrice: '2', minArea: '3', maxArea: '1' }), {});
  assert.deepEqual(searchPrefill({}), {});
});

test('marketplace Save search passes applied criteria and preserves the non-buyer entry flow', () => {
  const hooks = formHooks();
  let session = { accountId: 'buyer-a', version: 7 };
  const pushes = [];
  const load = loader({
    ...ui, react: { ...hooks.module, useEffect() {} },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'expo-router': { useRouter: () => ({ push: (href) => pushes.push(href) }), useLocalSearchParams: () => ({ city: 'Lahore', area: 'Bahria', minPrice: '0', bedrooms: '0', feature: 'rooms:kitchens' }) },
    '@tanstack/react-query': { useQuery: () => ({}) },
    '@/features/buyer/session': { currentBuyerSession: () => session },
    '@/features/marketplace/api': {}, '@/components/marketplace/SiteFooter': { SiteFooter: 'SiteFooter' },
  });
  const screen = load('src/app/properties.tsx').default();
  const render = () => hooks.render(screen.type, screen.props);
  const press = (label) => nodes(render(), (node) => node.type === 'Pressable' && nodes(node.props.children, (child) => child.type === 'Text' && child.props.children === label).length)[0].props.onPress();
  nodes(render(), (node) => node.props.accessibilityLabel === 'Open property filters')[0].props.onPress();
  nodes(render(), (node) => node.props.label === 'City')[0].props.onChange('Karachi');
  press('Save search');
  assert.deepEqual(pushes.at(-1), { pathname: '/buyer', params: { view: 'edit-search', source: 'marketplace', buyerSession: '7', city: 'Lahore', area: 'Bahria', minPrice: '0', bedrooms: '0' } });
  press('Apply / Search');
  press('Save search');
  assert.equal(pushes.at(-1).params.city, 'Karachi');
  session = undefined;
  press('Save search');
  assert.equal(pushes.at(-1).params.feature, 'save-search');
});

test('editor prefills reviewable criteria and submits through existing validation', async () => {
  const hooks = formHooks();
  const writes = [];
  const load = loader({ ...ui, react: hooks.module,
    '@tanstack/react-query': { useQueryClient: () => ({}) },
    '@/features/buyer/session': { isCurrentBuyerSession: () => true },
    '@/features/buyer/saved-queries': { changeSavedSearch: async (_client, _session, change) => writes.push(change) },
  });
  const { BuyerSavedSearchEditor } = load('src/components/buyer/BuyerSavedSearchEditor.tsx');
  const form = BuyerSavedSearchEditor({ session: { accountId: 'a', version: 1 }, prefill: { city: 'Lahore', minPrice: '0', bedrooms: '0', feature: 'x' }, onDone() {} }).props.children;
  const render = () => hooks.render(form.type, form.props);
  const field = (label) => nodes(render(), (node) => node.props.label === label)[0].props;
  assert.equal(field('City').value, 'Lahore');
  assert.equal(field('Minimum price (PKR)').value, '0');
  assert.equal(field('Bedrooms').value, '0');
  assert.equal(field('Search name').value, '');
  assert.equal(field('Alert frequency').value, 'instant');
  field('Search name').onChangeText('My search');
  field('City').onChangeText('Multan');
  field('Alert frequency').onChange('weekly');
  field('Save search').onPress();
  await new Promise(setImmediate);
  assert.deepEqual(writes, [{ action: 'create', input: { name: 'My search', filters: { city: 'Multan', minPrice: '0', bedrooms: '0' }, frequency: 'weekly' } }]);
});

test('prefill route rejects another session, arrays and edit overrides while direct creation stays empty', () => {
  let session = { accountId: 'a', version: 1 };
  let params = { view: 'edit-search', source: 'marketplace', buyerSession: '1', city: 'Lahore', feature: 'x' };
  const load = loader({ ...ui,
    'expo-router': { useLocalSearchParams: () => params, useRouter: () => ({}) },
    '@/features/auth/session-store': { useSession: (select) => select({ user: session ? { id: session.accountId } : null }) },
    '@/features/buyer/session': { currentBuyerSession: () => session },
    '@/components/buyer/BuyerDashboard': { BuyerDashboard: 'Dashboard' },
    '@/components/buyer/BuyerListings': {}, '@/components/buyer/BuyerProfileScreen': {}, '@/components/buyer/BuyerSavedSearches': {},
    '@/components/buyer/BuyerSavedSearchEditor': { BuyerSavedSearchEditor: 'Editor' }, '../properties': {},
  });
  const home = load('src/app/buyer/index.tsx').default;
  assert.deepEqual(home().props.prefill, { city: 'Lahore' });
  const key = home().key ?? home().props.key;
  params = { ...params, city: 'Multan' };
  assert.notEqual(home().key ?? home().props.key, key);
  params = { ...params, city: ['Lahore', 'Multan'] };
  assert.deepEqual(home().props.prefill, {});
  session = { accountId: 'b', version: 2 };
  assert.equal(home().props.prefill, undefined);
  session = { accountId: 'a', version: 1 };
  params = { ...params, id: searchId };
  assert.equal(home().props.prefill, undefined);
  assert.equal(home().props.id, searchId);
  params = { view: 'edit-search' };
  assert.equal(home().props.prefill, undefined);
  session = undefined;
  assert.equal(home(), null);
});

test('existing editor uses the saved record instead of marketplace prefill', () => {
  const hooks = formHooks();
  const load = loader({ ...ui, react: hooks.module,
    '@/features/buyer/session': { isCurrentBuyerSession: () => true },
    '@tanstack/react-query': { useQuery: () => ({ data: searches }), useQueryClient: () => ({}) },
    '@/features/buyer/saved-queries': { savedSearchesQuery() {} },
  });
  const { BuyerSavedSearchEditor } = load('src/components/buyer/BuyerSavedSearchEditor.tsx');
  const existing = BuyerSavedSearchEditor({ session: { accountId: 'a', version: 1 }, id: searchId, prefill: { city: 'Multan' }, onDone() {} }).props.children;
  const form = existing.type(existing.props);
  const tree = hooks.render(form.type, form.props);
  const field = (label) => nodes(tree, (node) => node.props.label === label)[0].props;
  assert.equal(field('City').value, 'Lahore');
  assert.equal(field('Search name').value, 'My search');
  assert.equal(field('Alert frequency').value, 'instant');
});

const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }), Fragment: 'Fragment' };
const native = new Proxy({ StyleSheet: { create: (value) => value }, Platform: { OS: 'android' }, Alert: { alert() {} } }, { get: (value, key) => value[key] ?? key });
const ui = {
  '@/components/buyer/BuyerNotifications': { BuyerNotifications: 'BuyerNotifications' },
  '@/components/buyer/BuyerNotificationEntry': { BuyerNotificationEntry: 'BuyerNotificationEntry' },
  '@/components/buyer/BuyerRequirements': { BuyerRequirements: 'BuyerRequirements', BuyerRequirementRoute: 'BuyerRequirementRoute' },
  '@/components/buyer/BuyerInquiries': { BuyerInquiries: 'BuyerInquiries' },
  '@/components/buyer/BuyerConversation': { BuyerConversationRoute: 'BuyerConversationRoute' },
  'react/jsx-runtime': jsx, 'react-native': native,
  'lucide-react-native': { Heart: 'Heart' },
  'expo-router': { useRouter: () => ({ push() {} }) },
  '@/components/marketplace/DiscoveryScreen': { DiscoveryScreen: 'DiscoveryScreen' },
  '@/components/marketplace/MarketplaceBrowse': { MarketplaceBrowseDock: 'MarketplaceBrowseDock', MarketplaceBrowseHeader: 'MarketplaceBrowseHeader' },
  '@/components/marketplace/PropertyListCard': { PropertyListCard: 'PropertyListCard' },
  '@/components/marketplace/QueryStates': { QueryEmpty: 'QueryEmpty', QueryError: 'QueryError', QueryLoading: 'QueryLoading', RefreshWarning: 'RefreshWarning' },
  '@/components/ui/Button': { Button: 'Button' }, '@/components/ui/Field': { Field: 'Field' }, '@/components/ui/Notice': { Notice: 'Notice' },
  '@/components/ui/SelectField': { SelectField: 'SelectField' },
  '@/features/navigation/corrections': { openHomeMaintenance: () => undefined },
  '@/lib/api-client': { getApiErrorMessage: (error) => error.message },
  '@/theme/marketplace': { marketplace: {} },
};

function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((node) => nodes(node, predicate));
  if (!tree?.props) return [];
  return [...(predicate(tree) ? [tree] : []), ...Object.values(tree.props).flatMap((value) => nodes(value, predicate))];
}

function formHooks() {
  const state = [];
  let cursor = 0;
  return {
    module: {
      useState(initial) {
        const slot = cursor++;
        if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
        return [state[slot], (update) => { state[slot] = typeof update === 'function' ? update(state[slot]) : update; }];
      },
      useRef(initial) { const slot = cursor++; return state[slot] ??= { current: initial }; },
    },
    render(fn, props) { cursor = 0; return fn(props); },
  };
}

test('the shared heart blocks duplicate removal from another surface and reflects the confirmed ID change', async (t) => {
  const pending = deferred();
  const started = deferred();
  const done = deferred();
  const h = harness(t, ({ method }) => {
    if (method === 'delete') { started.resolve(); return pending.promise; }
    return [propertyId];
  });
  const session = await h.signIn();
  await h.client.fetchQuery(h.savedPropertyIdsQuery(session));
  const load = loader({
    ...ui,
    '@/features/auth/session-store': { useSession: (select) => select(h.useSession.getState()) },
    '@/features/buyer/session': { currentBuyerSession: () => session, isCurrentBuyerSession: () => true },
    '@/features/buyer/saved-queries': h,
    '@tanstack/react-query': {
      useQueryClient: () => h.client,
      useIsMutating: (filter) => h.client.isMutating(filter),
      useQuery: (options) => ({ data: options.select(h.client.getQueryData(options.queryKey)) }),
      useMutation: (options) => {
        const observer = new MutationObserver(h.client, options);
        return { mutate: (save) => observer.mutate(save).then(done.resolve) };
      },
    },
  });
  const { PropertySaveControl } = load('src/components/buyer/PropertySaveControl.tsx');
  function render(savedInList = false) {
    const child = PropertySaveControl({ propertyId, title: listing.title, savedInList });
    const button = child.type(child.props);
    return button.type(button.props).props;
  }
  const listHeart = render(true);
  const detailsHeart = render();
  assert.equal(detailsHeart.accessibilityState.selected, true);
  listHeart.onPress();
  detailsHeart.onPress();
  await started.promise;
  assert.equal(render().accessibilityState.busy, true);
  assert.equal(h.requests.filter(({ method }) => method === 'delete').length, 1);
  pending.resolve({ deleted: true, propertyId });
  await done.promise;
  assert.equal(render().accessibilityState.selected, false);
  assert.equal(h.requests.length, 2);
});

test('saved properties empty, sort and refresh controls use the shared listing screen', () => {
  const hooks = formHooks();
  const session = { accountId: 'buyer-a', version: 1 };
  const query = { data: { items: [], total: 0 }, refetch() { refreshes++; } };
  let refreshes = 0;
  let lastSort;
  const load = loader({
    ...ui, react: hooks.module,
    '@tanstack/react-query': { useQuery: () => query, useQueryClient: () => ({ invalidateQueries() {} }) },
    '@/features/buyer/saved-queries': { savedPropertiesQuery: (_session, sort) => { lastSort = sort; }, savedPropertyIdsQuery: () => ({ queryKey: [] }) },
  });
  const { BuyerSavedProperties } = load('src/components/buyer/BuyerListings.tsx');
  const render = () => {
    const child = hooks.render(BuyerSavedProperties, { session }).props.children;
    return child.type(child.props).props;
  };
  const initial = render();
  assert.equal(lastSort, 'recent');
  assert.equal(nodes(initial.ListEmptyComponent, (node) => node.type === 'QueryEmpty').length, 1);
  assert.equal(nodes(initial.ListEmptyComponent, (node) => node.props.label === 'Browse properties').length, 1);
  const sort = nodes(initial.ListHeaderComponent, (node) => node.type === 'SelectField')[0];
  assert.deepEqual(sort.props.options.map((option) => option.value), ['recent', 'price_asc', 'price_desc']);
  sort.props.onChange('price_desc');
  render().refreshControl.props.onRefresh();
  assert.equal(lastSort, 'price_desc');
  assert.equal(refreshes, 1);
});

test('recommendations display personalization only when flagged and support loading, empty, retry and refresh', () => {
  const session = { accountId: 'buyer-a', version: 1 };
  let refreshes = 0;
  const query = { isPending: true, refetch() { refreshes++; } };
  const load = loader({
    ...ui,
    '@tanstack/react-query': { useQuery: () => query },
    '@/features/buyer/saved-queries': { recommendationsQuery() {} },
  });
  const { BuyerRecommendations } = load('src/components/buyer/BuyerListings.tsx');
  function render() {
    const child = BuyerRecommendations({ session }).props.children;
    return child.type(child.props).props;
  }
  assert.equal(render().ListEmptyComponent.type, 'QueryLoading');
  Object.assign(query, { isPending: false, error: new Error('Unavailable') });
  const error = render().ListEmptyComponent;
  assert.equal(error.type, 'QueryError');
  assert.equal(error.props.message, 'Unavailable');
  error.props.onRetry();
  Object.assign(query, { error: null, data: { items: [], personalized: false } });
  const empty = render();
  assert.equal(nodes(empty.ListEmptyComponent, (node) => node.type === 'QueryEmpty').length, 1);
  assert.equal(nodes(empty.ListHeaderComponent, (node) => node.props.children === 'Personalized recommendations').length, 0);
  Object.assign(query, { isRefetching: true, data: { items: [listing], personalized: true } });
  const results = render();
  assert.equal(nodes(results.ListHeaderComponent, (node) => node.props.children === 'Personalized recommendations').length, 1);
  assert.equal(results.renderItem({ item: listing }).props.property, listing);
  assert.equal(results.refreshControl.props.refreshing, true);
  results.refreshControl.props.onRefresh();
  assert.equal(refreshes, 2);
});

test('a failed saved-search submission preserves the draft, blocks repeated taps and allows retry', async () => {
  const hooks = formHooks();
  const session = { accountId: 'buyer-a', version: 1 };
  const pending = deferred();
  const requests = [];
  let finished = 0;
  const load = loader({
    ...ui, react: hooks.module,
    '@tanstack/react-query': { useQueryClient: () => ({}) },
    '@/features/buyer/session': { isCurrentBuyerSession: () => true },
    '@/features/buyer/saved-queries': { changeSavedSearch: async (_client, _session, change) => {
      requests.push(change);
      if (requests.length === 1) { await pending.promise; throw new Error('Try again later'); }
    } },
  });
  const { BuyerSavedSearchEditor } = load('src/components/buyer/BuyerSavedSearchEditor.tsx');
  const form = BuyerSavedSearchEditor({ session, onDone() { finished++; } }).props.children;
  const render = () => hooks.render(form.type, form.props);
  const field = (label) => nodes(render(), (node) => node.type === 'Field' && node.props.label === label)[0].props;
  const button = () => nodes(render(), (node) => node.type === 'Button' && node.props.label === 'Save search')[0].props;
  button().onPress();
  assert.match(field('Search name').error, /1 to 100/);
  assert.equal(requests.length, 0);
  field('Search name').onChangeText('First draft');
  field('City').onChangeText('Lahore');
  const submit = button().onPress;
  submit();
  submit();
  assert.equal(requests.length, 1);
  assert.equal(button().loading, true);
  pending.resolve();
  await new Promise(setImmediate);
  assert.equal(field('Search name').value, 'First draft');
  assert.equal(field('City').value, 'Lahore');
  assert.equal(nodes(render(), (node) => node.props.children === 'Try again later').length, 1);
  assert.equal(finished, 0);
  button().onPress();
  await new Promise(setImmediate);
  assert.deepEqual(requests[1], { action: 'create', input: { name: 'First draft', filters: { city: 'Lahore' }, frequency: 'instant' } });
  assert.equal(finished, 1);
});

test('saved search deletion waits for explicit confirmation', async () => {
  const hooks = formHooks();
  const session = { accountId: 'buyer-a', version: 1 };
  const writes = [];
  let buttons;
  const load = loader({
    ...ui, react: hooks.module,
    'react-native': new Proxy({ StyleSheet: { create: (value) => value }, Alert: { alert(_title, _text, actions) { buttons = actions; } } }, { get: (value, key) => value[key] ?? key }),
    '@tanstack/react-query': { useQuery: () => ({ data: searches }), useQueryClient: () => ({}) },
    '@/features/buyer/saved-queries': { savedSearchesQuery() {}, changeSavedSearch: async (_client, _session, change) => { writes.push(change); } },
    '@/features/buyer/session': { isCurrentBuyerSession: () => true },
  });
  const { BuyerSavedSearches } = load('src/components/buyer/BuyerSavedSearches.tsx');
  const props = hooks.render(BuyerSavedSearches, { session }).props.children.props;
  const card = props.renderItem({ item: searches[0] });
  card.props.onDelete();
  assert.deepEqual(writes, []);
  buttons[0].onPress();
  assert.deepEqual(writes, []);
  card.props.onDelete();
  buttons[1].onPress();
  await new Promise(setImmediate);
  assert.deepEqual(writes, [{ action: 'delete', id: searchId }]);
});

test('saved match navigation reuses the discovery screen only for the originating buyer session', () => {
  let session = { accountId: 'buyer-a', version: 1 };
  const params = { view: 'search-matches', buyerSession: '1', area: 'Bahria Town' };
  const load = loader({
    ...ui,
    'expo-router': { useLocalSearchParams: () => params, useRouter: () => ({}) },
    '@/features/auth/session-store': { useSession: (select) => select({ user: session ? { id: session.accountId } : null }) },
    '@/features/buyer/session': { currentBuyerSession: () => session },
    '@/components/buyer/BuyerDashboard': { BuyerDashboard: 'Dashboard' },
    '@/components/buyer/BuyerListings': {}, '@/components/buyer/BuyerProfileScreen': {},
    '@/components/buyer/BuyerSavedSearches': {}, '@/components/buyer/BuyerSavedSearchEditor': {},
    '../properties': { default: 'PropertiesScreen', __esModule: true },
  });
  const { default: BuyerHome } = load('src/app/buyer/index.tsx');
  assert.equal(BuyerHome().type, 'PropertiesScreen');
  session = { accountId: 'buyer-b', version: 2 };
  assert.equal(BuyerHome().type, 'Dashboard');
  session = undefined;
  assert.equal(BuyerHome(), null);
});
