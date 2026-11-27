const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { QueryClient } = require('@tanstack/react-query');
const { AxiosError } = require('axios');
const root = join(__dirname, '..');
const id = '507f1f77bcf86cd799439011', offerId = '507f1f77bcf86cd799439012', propertyId = '507f1f77bcf86cd799439013', conversationId = '507f1f77bcf86cd799439014';
const timestamp = '2026-11-19T05:00:00.000Z';
const offer = { id: offerId, requirementId: id, status: 'pending', message: 'A suitable home', createdAt: timestamp,
  property: { id: propertyId, title: 'Garden home', price: 10000000, areaSize: 5, areaUnit: 'Marla', purpose: 'Sale', propertyType: 'House', images: ['/home.jpg'],
    location: { city: 'Lahore', area: 'Bahria Town' }, features: { bedrooms: 3, bathrooms: 2 } }, agent: { name: 'Sana', agencyName: 'Agency', isVerified: true } };
const requirement = { id, title: 'Family home', description: 'A home near school', purpose: 'buy', propertyType: 'House', location: { city: 'Lahore', area: 'Bahria Town, Sector C' },
  minBudget: 0, maxBudget: 10000000, minArea: 0, maxArea: 5, areaUnit: 'Marla', bedrooms: 0, bathrooms: 2, status: 'published', offers: [offer], offerCount: 1, createdAt: timestamp };
const input = { title: requirement.title, description: requirement.description, purpose: 'buy', propertyType: 'House', location: requirement.location };
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };
const tick = () => new Promise(setImmediate);

function loader(overrides = {}) {
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} }; modules.set(file, module);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    new Function('exports', 'require', 'module', code)(module.exports, (name) => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (/\.(png|jpg)$/.test(name)) return name;
      if (!name.startsWith('.') && !name.startsWith('@/')) return require(name);
      const path = name.startsWith('@/') ? join(root, 'src', name.slice(2)) : resolve(dirname(file), name);
      return load(existsSync(`${path}.ts`) ? `${path}.ts` : `${path}.tsx`);
    }, module);
    return module.exports;
  }
  return (path) => load(join(root, path));
}
function harness(t, handler) {
  const requests = [], storage = new Map();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const load = loader({ '@/config/env': { API_BASE_URL: 'https://example.test/api/v1', API_ORIGIN: 'https://example.test' },
    'expo-secure-store': { getItemAsync: async (key) => storage.get(key) ?? null, setItemAsync: async (key, value) => storage.set(key, value), deleteItemAsync: async (key) => storage.delete(key) } });
  const { apiClient } = load('src/lib/api-client.ts'); const { useSession, onSignOut } = load('src/features/auth/session-store.ts');
  const sessions = load('src/features/buyer/session.ts'); const queries = load('src/features/buyer/requirements-queries.ts');
  const off = onSignOut(() => client.removeQueries({ predicate: (query) => query.queryKey[0] === 'private' }));
  t.after(() => { off(); client.clear(); });
  apiClient.defaults.adapter = async (config) => {
    const request = { method: config.method, url: config.url, params: config.params, body: config.data && JSON.parse(config.data), auth: config.headers.get('Authorization'), signal: config.signal };
    requests.push(request);
    return { config, status: 200, statusText: 'OK', headers: {}, data: { success: true, data: await handler(request) } };
  };
  return { client, requests, load, useSession, ...sessions, ...queries, api: load('src/features/buyer/requirements-api.ts'),
    async signIn(accountId = 'buyer-a', role = 'buyer') {
      await useSession.getState().signIn({ user: { id: accountId, name: 'Buyer', email: 'buyer@example.test', role }, accessToken: `mock-${accountId}` }, 'real-estate'); return sessions.currentBuyerSession();
    } };
}

test('list and detail use verified buyer routes; offers deduplicate and keep the correct requirement relationship', async (t) => {
  const h = harness(t, ({ url }) => url.endsWith(id) ? requirement : [{ ...requirement, offers: [offer, offer] }]); const session = await h.signIn();
  const list = await h.client.fetchQuery(h.requirementsQuery(session)); const detail = await h.client.fetchQuery(h.requirementQuery(session, id));
  assert.equal(list[0].offers.length, 1); assert.equal(list[0].offers[0].requirementId, id); assert.equal(detail.id, id);
  assert.equal(detail.minBudget, 0); assert.equal(detail.bedrooms, 0); assert.equal(detail.offers[0].property.price, 10000000);
  assert.deepEqual(h.requests.map(({ method, url, params, auth }) => [method, url, params, auth]), [
    ['get', '/requirements/buyer', undefined, 'Bearer mock-buyer-a'], ['get', `/requirements/buyer/${id}`, undefined, 'Bearer mock-buyer-a']]);
});

test('empty responses and missing property/agent context remain honest; cross-requirement offers and invalid IDs are rejected', async (t) => {
  let data = []; const h = harness(t, () => data); const session = await h.signIn();
  assert.deepEqual(await h.client.fetchQuery(h.requirementsQuery(session)), []);
  data = { ...requirement, offers: [{ ...offer, property: null, agent: null }] };
  const result = await h.api.getRequirement(id, new AbortController().signal);
  assert.equal(result.offers[0].property, undefined); assert.equal(result.offers[0].agent, undefined);
  data = { ...requirement, offers: [{ ...offer, requirementId: propertyId }] };
  await assert.rejects(h.api.getRequirement(id, new AbortController().signal), /Invalid offer/);
  await assert.rejects(h.api.getRequirement('bad', new AbortController().signal), /Invalid requirement link/);
});

test('form maps every supported criterion, keeps zero numeric and preserves buy/rent and units', () => {
  const { requirementDraft, prepareRequirement } = loader()('src/features/buyer/requirements.ts');
  const draft = requirementDraft(requirement); const result = prepareRequirement(draft);
  assert.deepEqual(result.errors, {}); assert.equal(result.create.purpose, 'buy'); assert.equal(result.create.minBudget, 0);
  assert.equal(result.create.minArea, 0); assert.equal(result.create.bedrooms, 0); assert.equal(result.create.areaUnit, 'Marla');
  assert.equal(typeof result.create.maxBudget, 'number');
  assert.equal(prepareRequirement({ ...draft, purpose: 'rent', areaUnit: 'SqFt' }).create.areaUnit, 'SqFt');
});

test('create omits empty numeric criteria; edit explicitly clears the nullable fields', () => {
  const { requirementDraft, prepareRequirement } = loader()('src/features/buyer/requirements.ts');
  const result = prepareRequirement({ ...requirementDraft(), title: 'Home', description: 'Details', area: 'Bahria Town' });
  assert.deepEqual(result.create, { title: 'Home', description: 'Details', purpose: 'buy', propertyType: 'House', location: { city: 'Lahore', area: 'Bahria Town' } });
  assert.deepEqual(result.patch, { ...result.create, minBudget: null, maxBudget: null, minArea: null, maxArea: null, bedrooms: null, bathrooms: null, areaUnit: null });
});

test('field validation matches DTO limits, launch location, range ordering and integer counts', () => {
  const { requirementDraft, prepareRequirement } = loader()('src/features/buyer/requirements.ts');
  const valid = requirementDraft(requirement);
  for (const [field, value] of [['title', ''], ['title', 'x'.repeat(121)], ['description', 'x'.repeat(2001)], ['purpose', 'Sale'], ['propertyType', 'Apartment'], ['city', 'Karachi'], ['area', 'DHA'], ['minBudget', '-1'], ['maxBudget', '100000000001'], ['minArea', 'NaN'], ['maxArea', '1000001'], ['bedrooms', '1.5'], ['bathrooms', '51'], ['areaUnit', 'Acres']]) {
    assert.ok(prepareRequirement({ ...valid, [field]: value }).errors[field], `${field}: ${value}`);
  }
  assert.ok(prepareRequirement({ ...valid, minBudget: '2', maxBudget: '1' }).errors.maxBudget);
  assert.ok(prepareRequirement({ ...valid, minArea: '2', maxArea: '1' }).errors.maxArea);
});

test('create and edit send only DTO fields, exact numeric types and supported null clearing', async (t) => {
  const h = harness(t, () => ({ ...requirement, status: 'draft', offers: undefined })); await h.signIn(); const signal = new AbortController().signal;
  await h.api.createRequirement({ ...input, minBudget: 0, feature: 'unsupported', status: 'published' }, signal);
  assert.deepEqual(h.requests[0].body, { ...input, minBudget: 0 });
  const { prepareRequirement, requirementDraft } = h.load('src/features/buyer/requirements.ts');
  const patch = prepareRequirement({ ...requirementDraft(), title: 'Home', description: 'Details', area: 'Bahria Town' }).patch;
  await h.api.updateRequirement(id, patch, signal);
  assert.equal(h.requests[0].method, 'post'); assert.equal(h.requests[1].method, 'patch'); assert.equal(h.requests[1].url, `/requirements/buyer/${id}`);
  assert.equal(h.requests[1].body.minBudget, null); assert.equal(h.requests[1].body.areaUnit, null);
});

test('requirement actions reflect the actual status machine and draft deletion constraints', () => {
  const { requirementActions, canRespondToOffer } = loader()('src/features/buyer/requirements.ts');
  assert.deepEqual(requirementActions({ ...requirement, status: 'draft', offers: [], offerCount: 0 }), ['publish', 'close', 'delete']);
  assert.deepEqual(requirementActions({ ...requirement, status: 'draft' }), ['publish', 'close']);
  assert.deepEqual(requirementActions(requirement), ['pause', 'close']);
  assert.deepEqual(requirementActions({ ...requirement, status: 'paused' }), ['publish', 'close']);
  for (const status of ['closed', 'suspended']) assert.deepEqual(requirementActions({ ...requirement, status }), []);
  assert.equal(canRespondToOffer(requirement, offer), true);
  for (const status of ['draft', 'paused', 'closed', 'suspended']) assert.equal(canRespondToOffer({ ...requirement, status }, offer), false);
  for (const status of ['accepted', 'rejected']) assert.equal(canRespondToOffer(requirement, { ...offer, status }), false);
});

test('publish/pause/close/delete use exact methods with no invented body', async (t) => {
  const h = harness(t, ({ method, url }) => method === 'delete' ? { id, deleted: true } : { ...requirement, status: url.endsWith('pause') ? 'paused' : url.endsWith('close') ? 'closed' : 'published', offers: undefined });
  const session = await h.signIn();
  for (const action of ['publish', 'pause', 'close', 'delete']) await h.changeRequirement(h.client, session, { action, id });
  assert.deepEqual(h.requests.map(({ method, url, body }) => [method, url, body]), [
    ['post', `/requirements/buyer/${id}/publish`, undefined], ['post', `/requirements/buyer/${id}/pause`, undefined], ['post', `/requirements/buyer/${id}/close`, undefined], ['delete', `/requirements/buyer/${id}`, undefined] ]);
});

test('accept/reject POST confirmed offers reconcile without closing the requirement or changing other pending offers', async (t) => {
  const h = harness(t, ({ method, url }) => method === 'get' ? requirement : ({ ...offer, status: url.endsWith('accept') ? 'accepted' : 'rejected', conversationId })); const session = await h.signIn();
  const other = { ...offer, id: propertyId };
  const data = (await (async () => { const h2 = harness(t, () => ({ ...requirement, offers: [offer, other] })); await h2.signIn(); return h2.api.getRequirement(id, new AbortController().signal); })());
  h.client.setQueryData(h.requirementsListKey(session), [data]); h.client.setQueryData(h.requirementQuery(session, id).queryKey, data);
  const overviewKey = h.load('src/features/buyer/queries.ts').buyerQueries(session).overview.queryKey;
  const inboxKey = h.load('src/features/buyer/messaging-queries.ts').inquiriesQuery(session).queryKey;
  h.client.setQueryData(overviewKey, { receivedOffers: 2 }); h.client.setQueryData(inboxKey, []);
  await h.changeRequirement(h.client, session, { action: 'accept', id, offerId });
  const current = h.client.getQueryData(h.requirementQuery(session, id).queryKey);
  assert.equal(current.status, 'published'); assert.equal(current.offers[0].status, 'accepted'); assert.equal(current.offers[1].status, 'pending');
  assert.equal(current.offers[0].conversationId, conversationId);
  assert.equal(h.client.getQueryState(overviewKey).isInvalidated, true); assert.equal(h.client.getQueryState(inboxKey).isInvalidated, true);
  await h.changeRequirement(h.client, session, { action: 'reject', id, offerId });
  assert.deepEqual(h.requests.map(({ method, url, body }) => [method, url, body]), [ ['get', `/requirements/buyer/${id}`, undefined], ['post', `/requirements/buyer/${id}/offers/${offerId}/accept`, undefined], ['get', `/requirements/buyer/${id}`, undefined], ['post', `/requirements/buyer/${id}/offers/${offerId}/reject`, undefined] ]);
});

test('mutation confirmation invalidates list/detail/overview and keeps unrelated buyer data intact', async (t) => {
  const h = harness(t, () => ({ ...requirement, offers: undefined, status: 'draft' })); const session = await h.signIn();
  const detailKey = h.requirementQuery(session, id).queryKey, listKey = h.requirementsListKey(session), overviewKey = h.load('src/features/buyer/queries.ts').buyerQueries(session).overview.queryKey;
  for (const key of [detailKey, listKey, overviewKey, ['private', 'buyer', session.accountId, session.version, 'profile']]) h.client.setQueryData(key, { cached: true });
  const { prepareRequirement, requirementDraft } = h.load('src/features/buyer/requirements.ts');
  await h.changeRequirement(h.client, session, { action: 'edit', id, input: prepareRequirement(requirementDraft(requirement)).patch });
  for (const key of [detailKey, listKey, overviewKey]) assert.equal(h.client.getQueryState(key).isInvalidated, true);
  assert.equal(h.client.getQueryState(['private', 'buyer', session.accountId, session.version, 'profile']).isInvalidated, false);
});

test('conflicts never invent a successful status and force server revalidation', async (t) => {
  const h = harness(t, ({ method }) => { if (method === 'get') return requirement; throw new AxiosError('Raw stack', '', undefined, undefined, { status: 409, data: { message: 'raw error' } }); }); const session = await h.signIn();
  h.client.setQueryData(h.requirementQuery(session, id).queryKey, requirement); h.client.setQueryData(h.requirementsListKey(session), [requirement]);
  await assert.rejects(h.changeRequirement(h.client, session, { action: 'accept', id, offerId }));
  assert.equal(h.client.getQueryData(h.requirementQuery(session, id).queryKey).offers[0].status, 'pending');
  assert.equal(h.client.getQueryState(h.requirementQuery(session, id).queryKey).isInvalidated, true);
  const { requirementError } = h.load('src/features/buyer/requirements.ts');
  assert.doesNotMatch(requirementError(new AxiosError('raw stack')), /raw stack/);
});

test('duplicate mutation taps from different surfaces create only one request', async (t) => {
  const pending = deferred(), started = deferred();
  const h = harness(t, async () => { started.resolve(); await pending.promise; return { ...requirement, status: 'draft', offers: undefined }; }); const session = await h.signIn();
  const first = h.changeRequirement(h.client, session, { action: 'create', input }); await started.promise;
  await assert.rejects(h.changeRequirement(h.client, session, { action: 'create', input }), /already in progress/);
  assert.equal(h.requests.length, 1); pending.resolve(); await first;
});

test('legacy accepted-offer conversation fallback uses the existing buyer inquiry payload', async (t) => {
  const h = harness(t, () => ({ conversation: { id: conversationId } })); const session = await h.signIn();
  const saved = await h.changeRequirement(h.client, session, { action: 'conversation', id, propertyId, title: requirement.title });
  assert.equal(saved.result, conversationId);
  assert.deepEqual(h.requests[0].body, { propertyId, message: `I am contacting you about the property offered for my requirement "${requirement.title}".` });
  assert.equal(h.requests[0].url, '/buyer/inquiries');
});

test('account-switch cancellation isolates list, detail and in-flight changes, including late responses', async (t) => {
  const pending = deferred(), started = deferred(); let count = 0;
  const h = harness(t, async ({ method, url }) => { if (++count === 3) started.resolve(); await pending.promise; return method === 'post' ? { ...offer, status: 'accepted', conversationId } : url.endsWith(id) ? requirement : [requirement]; });
  const a = await h.signIn();
  const reads = [h.requirementsQuery(a), h.requirementQuery(a, id)].map((options) => h.client.fetchQuery(options).catch((e) => e));
  const write = h.changeRequirement(h.client, a, { action: 'accept', id, offerId }).catch((e) => e); await started.promise;
  const b = await h.signIn('buyer-b'); assert.ok(h.requests.every((r) => r.signal.aborted)); pending.resolve();
  assert.ok((await Promise.all([...reads, write])).every((value) => value instanceof Error));
  assert.notDeepEqual(h.requirementQuery(a, id).queryKey, h.requirementQuery(b, id).queryKey);
  assert.equal(h.client.getQueryData(h.requirementsListKey(b)), undefined); assert.equal(h.client.getQueryData(h.requirementQuery(b, id).queryKey), undefined);
  assert.equal(h.client.getQueryData(h.requirementQuery(a, id).queryKey), undefined);
});

test('sign-out clears requirement and embedded-offer data and excludes other roles', async (t) => {
  const h = harness(t, () => [requirement]); const session = await h.signIn(); await h.client.fetchQuery(h.requirementsQuery(session));
  await h.useSession.getState().signOut(); assert.equal(h.client.getQueryCache().getAll().length, 0);
  assert.equal(await h.signIn('agent', 'agent'), undefined);
  await assert.rejects(h.buyerRequest(session, async () => requirement), /cancelled/);
});

const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }) };
const native = new Proxy({ StyleSheet: { create: (value) => value }, Platform: { OS: 'android' }, Alert: { alert() {} } }, { get: (o, k) => o[k] ?? k });
function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((value) => nodes(value, predicate));
  if (!tree?.props) return [];
  return [...(predicate(tree) ? [tree] : []), ...Object.values(tree.props).flatMap((value) => nodes(value, predicate))];
}
function hooks() {
  const states = [], effects = []; let cursor = 0, queued = [];
  return { module: {
    useState(value) { const slot = cursor++; if (!(slot in states)) states[slot] = typeof value === 'function' ? value() : value; return [states[slot], (value) => { states[slot] = typeof value === 'function' ? value(states[slot]) : value; }]; },
    useRef(value) { const slot = cursor++; return states[slot] ??= { current: value }; },
    useEffect(fn, deps) { const slot = cursor++; if (!effects[slot] || deps.some((v, i) => v !== effects[slot].deps[i])) queued.push(() => { effects[slot]?.cleanup?.(); effects[slot] = { deps, cleanup: fn() }; }); }, useCallback(fn) { return fn; },
  }, render(fn, props) { cursor = 0; queued = []; const value = fn(props); queued.forEach((fn) => fn()); return value; } };
}
const ui = { 'react/jsx-runtime': jsx, 'react-native': native,
  '@/components/marketplace/DiscoveryScreen': { DiscoveryScreen: 'DiscoveryScreen' }, '@/components/marketplace/RemoteImage': { RemoteImage: 'RemoteImage' },
  '@/components/marketplace/QueryStates': { QueryEmpty: 'QueryEmpty', QueryError: 'QueryError', QueryLoading: 'QueryLoading', RefreshWarning: 'RefreshWarning' },
  '@/components/ui/Button': { Button: 'Button' }, '@/components/ui/Field': { Field: 'Field' }, '@/components/ui/Notice': { Notice: 'Notice' }, '@/components/ui/SelectField': { SelectField: 'SelectField' },
  '@/features/buyer/session': { isCurrentBuyerSession: () => true }, '@/features/buyer/use-requirements-active': { useRequirementsActive: () => true },
  '@/lib/api-client': { getApiErrorMessage: () => 'Unable to complete request.' },
};
function screenHarness(overrides = {}) {
  const state = hooks(), pushes = [], changes = []; let buttons;
  const load = loader({ ...ui, react: state.module,
    'react-native': new Proxy({ ...native, StyleSheet: native.StyleSheet, Platform: native.Platform, Alert: { alert(_title, _text, options) { buttons = options; } } }, { get: (o, k) => o[k] ?? k }),
    'expo-router': { useRouter: () => ({ push: (href) => pushes.push(href), canGoBack: () => false, replace: (href) => pushes.push(href) }) },
    '@tanstack/react-query': { useQueryClient: () => ({}) },
    '@/features/buyer/requirements-queries': { requirementsQuery: () => ({}), requirementQuery: () => ({}), changeRequirement: async (_c, _s, change) => { changes.push(change); return { result: change.action === 'conversation' ? conversationId : requirement }; } },
    ...overrides });
  return { state, load, pushes, changes, buttons: () => buttons };
}
const session = { accountId: 'buyer-a', version: 1 };

test('requirements/inbox list states, supported criteria, entry points and refresh are native', () => {
  let retries = 0; const query = { isPending: true, refetch() { retries++; } }; let options;
  const h = screenHarness({ '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: (value) => { options = value; return query; } } });
  const { BuyerRequirements } = h.load('src/components/buyer/BuyerRequirements.tsx'); const render = (offersOnly = false) => h.state.render(BuyerRequirements, { session, offersOnly });
  assert.equal(nodes(render(), (n) => n.type === 'QueryLoading').length, 1); assert.equal(options.refetchInterval, 10000);
  query.isPending = false; query.isError = true; nodes(render(), (n) => n.type === 'QueryError')[0].props.onRetry(); assert.equal(retries, 1);
  query.isError = false; query.data = []; assert.equal(nodes(render(), (n) => n.type === 'QueryEmpty').length, 1);
  assert.equal(nodes(render(true), (n) => n.type === 'QueryEmpty')[0].props.message, 'No property offers received yet.');
  query.data = [requirement]; const tree = render(); const list = nodes(tree, (n) => n.type === 'FlatList')[0]; const card = list.props.renderItem({ item: requirement });
  const summary = nodes(card, (n) => typeof n.type === 'function' && n.type.name === 'RequirementSummary')[0];
  assert.match(JSON.stringify(summary.type(summary.props)), /Minimum budget:|Minimum area:|0/);
  nodes(card, (n) => n.props.label === 'View requirement and offers')[0].props.onPress();
  assert.equal(h.pushes[0].params.id, id); assert.equal(h.pushes[0].params.buyerSession, '1');
  nodes(tree, (n) => n.props.label === 'Create requirement')[0].props.onPress(); assert.equal(h.pushes[1].params.view, 'create-requirement');
  list.props.refreshControl.props.onRefresh(); assert.equal(retries, 2);
});

test('received offers display actual fields, deduplicate, and navigate to valid property and offer detail references', () => {
  const h = screenHarness({ '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: () => ({ data: [{ ...requirement, offers: [offer, offer] }] }) } });
  const { BuyerRequirements } = h.load('src/components/buyer/BuyerRequirements.tsx'); const list = nodes(h.state.render(BuyerRequirements, { session, offersOnly: true }), (n) => n.type === 'FlatList')[0];
  assert.equal(list.props.data.length, 1);
  const card = list.props.renderItem({ item: list.props.data[0] }); const body = card.type(card.props);
  assert.match(JSON.stringify(body), /Sana/); assert.match(JSON.stringify(body), /A suitable home/); assert.match(JSON.stringify(body), /pending/);
  assert.doesNotMatch(JSON.stringify(body), /Offer amount|Expiry date/);
  nodes(body, (n) => n.props.label === 'View property')[0].props.onPress();
  nodes(body, (n) => n.props.label === 'View offer details')[0].props.onPress();
  assert.equal(h.pushes[0].params.id, propertyId); assert.equal(h.pushes[1].params.offerId, offerId); assert.equal(h.pushes[1].params.id, id);
  const missing = { ...card.props, offer: { ...offer, property: undefined, agent: undefined } }; const missingBody = card.type(missing);
  assert.equal(nodes(missingBody, (n) => n.props.label === 'View property').length, 0);
});

test('accept and close require confirmation, reject is immediate, and duplicate taps remain blocked', async () => {
  const pending = deferred(), writes = []; let alertText;
  const h = screenHarness({
    'react-native': new Proxy({ StyleSheet: native.StyleSheet, Alert: { alert(_title, text, buttons) { alertText = text; h.confirmButtons = buttons; } } }, { get: (o, k) => o[k] ?? k }),
    '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: () => ({ data: [requirement] }) },
    '@/features/buyer/requirements-queries': { requirementsQuery: () => ({}), changeRequirement: async (_c, _s, change) => { writes.push(change); await pending.promise; return { result: offer }; } },
  });
  const { BuyerRequirements } = h.load('src/components/buyer/BuyerRequirements.tsx');
  const render = () => h.state.render(BuyerRequirements, { session, offersOnly: true });
  const list = nodes(render(), (n) => n.type === 'FlatList')[0]; const card = list.props.renderItem({ item: list.props.data[0] }); const body = card.type(card.props);
  nodes(body, (n) => n.props.label === 'Accept offer')[0].props.onPress(); assert.equal(writes.length, 0); assert.match(alertText, /Other offers will remain pending/);
  h.confirmButtons[1].onPress(); h.confirmButtons[1].onPress(); assert.equal(writes.length, 1);
  pending.resolve(); await tick();
  nodes(body, (n) => n.props.label === 'Reject offer')[0].props.onPress(); await tick(); assert.equal(writes[1].action, 'reject');
});

test('form creates and edits through validated payloads, retains failures, and blocks duplicate saves', async () => {
  const pending = deferred(), writes = []; let fail = true; let done = 0;
  const h = screenHarness({ '@/features/buyer/requirements-queries': { changeRequirement: async (_c, _s, change) => { writes.push(change); await pending.promise; if (fail) throw new Error('raw stack'); return { result: requirement }; } } });
  const { BuyerRequirementEditor } = h.load('src/components/buyer/BuyerRequirementEditor.tsx');
  const render = () => h.state.render(BuyerRequirementEditor, { session, onDone: () => done++ });
  const field = (label) => nodes(render(), (n) => n.props.label === label)[0].props;
  field('Save as draft').onPress(); assert.equal(writes.length, 0); assert.ok(field('Requirement title').error);
  field('Requirement title').onChangeText('Home'); field('Area / locality').onChangeText('Bahria Town'); field('Additional details').onChangeText('Details'); field('Minimum budget (PKR)').onChangeText('0');
  const submit = field('Save as draft').onPress; submit(); submit(); assert.equal(writes.length, 1); assert.equal(field('Save as draft').loading, true);
  pending.resolve(); await tick(); assert.equal(field('Requirement title').value, 'Home'); assert.equal(done, 0);
  assert.doesNotMatch(JSON.stringify(render()), /raw stack/);
  fail = false; field('Save as draft').onPress(); await tick(); assert.equal(done, 1); assert.equal(writes[1].input.minBudget, 0);
  const edit = screenHarness(); const Editor = edit.load('src/components/buyer/BuyerRequirementEditor.tsx').BuyerRequirementEditor;
  const editRender = () => edit.state.render(Editor, { session, original: { ...requirement, status: 'draft' }, onDone() {} });
  nodes(editRender(), (n) => n.props.label === 'Minimum budget (PKR)')[0].props.onChangeText('');
  nodes(editRender(), (n) => n.props.label === 'Save changes')[0].props.onPress(); await tick();
  assert.equal(edit.changes[0].action, 'edit'); assert.equal(edit.changes[0].input.minBudget, null);
});

test('editing a non-draft is denied; an external status change retains the local draft and disables saving', () => {
  const h = screenHarness(); const { BuyerRequirementEditor } = h.load('src/components/buyer/BuyerRequirementEditor.tsx'); let original = { ...requirement, status: 'draft' };
  const render = () => h.state.render(BuyerRequirementEditor, { session, original, onDone() {} });
  nodes(render(), (n) => n.props.label === 'Requirement title')[0].props.onChangeText('Unsaved local title'); original = { ...original, title: 'Server title', status: 'published' };
  assert.equal(nodes(render(), (n) => n.props.label === 'Requirement title')[0].props.value, 'Unsaved local title');
  assert.equal(nodes(render(), (n) => n.props.label === 'Save changes')[0].props.disabled, true);
  const other = screenHarness(); const Editor = other.load('src/components/buyer/BuyerRequirementEditor.tsx').BuyerRequirementEditor;
  assert.equal(other.state.render(Editor, { session, original: requirement, onDone() {} }).type, 'QueryEmpty');
});

test('detail routes reject malformed IDs, array parameters and another buyer session', () => {
  const h = screenHarness(); const { BuyerRequirementRoute } = h.load('src/components/buyer/BuyerRequirements.tsx');
  for (const params of [{ view: 'requirement', id: 'bad' }, { view: 'requirement', id: [id] }, { view: 'requirement', id, buyerSession: '2' }, { view: 'offer', id, offerId: ['bad'] }]) {
    assert.equal(BuyerRequirementRoute({ session, params }).props.children.type, 'QueryEmpty');
  }
  const direct = BuyerRequirementRoute({ session, params: { view: 'requirement', id } }); assert.equal(direct.props.id, id);
  const create = BuyerRequirementRoute({ session, params: { view: 'create-requirement', buyerSession: '1' } }); assert.equal(create.props.children.props.session, session);
});

test('close and delete draft wait for native confirmation and cancelled actions do not write', async () => {
  const draft = { ...requirement, status: 'draft', offers: [], offerCount: 0 };
  const h = screenHarness({ '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: () => ({ data: [draft] }) } });
  const { BuyerRequirements } = h.load('src/components/buyer/BuyerRequirements.tsx');
  const render = () => h.state.render(BuyerRequirements, { session });
  const list = nodes(render(), (n) => n.type === 'FlatList')[0]; const card = list.props.renderItem({ item: draft });
  const buttons = nodes(card, (n) => n.type?.name === 'RequirementButtons')[0]; const body = buttons.type(buttons.props);
  nodes(body, (n) => n.props.label === 'Close requirement')[0].props.onPress();
  assert.equal(h.changes.length, 0); assert.equal(h.buttons()[0].style, 'cancel');
  h.buttons()[1].onPress(); await tick(); assert.equal(h.changes[0].action, 'close');
  nodes(body, (n) => n.props.label === 'Delete draft')[0].props.onPress();
  assert.equal(h.changes.length, 1); h.buttons()[1].onPress(); await tick(); assert.equal(h.changes[1].action, 'delete');
});

test('requirement/offer details handle loading, missing offer, missing property and inaccessible responses', async () => {
  let query = { isPending: true, refetch() { refreshes++; } }; let refreshes = 0;
  const h = screenHarness({ '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: () => query } });
  const { BuyerRequirementRoute } = h.load('src/components/buyer/BuyerRequirements.tsx');
  const route = BuyerRequirementRoute({ session, params: { view: 'offer', id, offerId } });
  const render = () => h.state.render(route.type, route.props);
  assert.equal(nodes(render(), (n) => n.type === 'QueryLoading').length, 1);
  query.isPending = false; query.isError = true; query.error = new AxiosError('', '', undefined, undefined, { status: 404 });
  nodes(render(), (n) => n.type === 'QueryError')[0].props.onRetry(); assert.equal(refreshes, 1);
  query.isError = false; query.error = undefined; query.data = { ...requirement, offers: [] };
  assert.match(nodes(render(), (n) => n.type === 'QueryEmpty')[0].props.message, /no longer available/);
  query.data = { ...requirement, offers: [{ ...offer, property: undefined }] };
  const card = nodes(render(), (n) => n.type?.name === 'OfferCard')[0];
  assert.equal(nodes(card.type(card.props), (n) => n.props.label === 'View property').length, 0);
});

test('accepted offers open the returned conversation and only use the legacy fallback when necessary', async () => {
  let accepted = { ...offer, status: 'accepted', conversationId };
  const query = { data: [{ ...requirement, offers: [accepted] }] };
  const h = screenHarness({ '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: () => query } });
  const { BuyerRequirements } = h.load('src/components/buyer/BuyerRequirements.tsx');
  const card = () => { const list = nodes(h.state.render(BuyerRequirements, { session, offersOnly: true }), (n) => n.type === 'FlatList')[0]; const child = list.props.renderItem({ item: list.props.data[0] }); return child.type(child.props); };
  assert.equal(nodes(card(), (n) => n.props.label === 'Accept offer').length, 0);
  nodes(card(), (n) => n.props.label === 'Continue conversation')[0].props.onPress(); assert.equal(h.pushes[0].params.id, conversationId);
  assert.equal(h.changes.length, 0);
  accepted = { ...accepted, conversationId: undefined }; query.data = [{ ...requirement, offers: [accepted] }];
  nodes(card(), (n) => n.props.label === 'Start conversation')[0].props.onPress(); await tick();
  assert.equal(h.changes[0].action, 'conversation'); assert.equal(h.pushes[1].params.buyerSession, '1');
});

test('a late requirement save cannot navigate or clear the old-account form after session changes', async () => {
  const pending = deferred(); let current = true, done = 0;
  const h = screenHarness({ '@/features/buyer/session': { isCurrentBuyerSession: () => current },
    '@/features/buyer/requirements-queries': { changeRequirement: async () => { await pending.promise; return { result: requirement }; } } });
  const { BuyerRequirementEditor } = h.load('src/components/buyer/BuyerRequirementEditor.tsx');
  const render = () => h.state.render(BuyerRequirementEditor, { session, original: { ...requirement, status: 'draft' }, onDone: () => done++ });
  nodes(render(), (n) => n.props.label === 'Requirement title')[0].props.onChangeText('My unsaved draft');
  nodes(render(), (n) => n.props.label === 'Save changes')[0].props.onPress(); current = false; pending.resolve(); await tick();
  assert.equal(done, 0); assert.equal(nodes(render(), (n) => n.props.label === 'Requirement title')[0].props.value, 'My unsaved draft');
});

test('requirements polling and manual refresh stop when inactive', () => {
  let active = false, options, count = 0;
  const h = screenHarness({ '@/features/buyer/use-requirements-active': { useRequirementsActive: () => active },
    '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: (value) => { options = value; return { data: [], refetch() { count++; } }; } } });
  const { BuyerRequirements } = h.load('src/components/buyer/BuyerRequirements.tsx');
  const render = () => h.state.render(BuyerRequirements, { session });
  nodes(render(), (n) => n.type === 'RefreshControl')[0].props.onRefresh(); assert.equal(options.refetchInterval, false); assert.equal(options.enabled, false); assert.equal(count, 0);
  active = true; nodes(render(), (n) => n.type === 'RefreshControl')[0].props.onRefresh(); assert.equal(options.refetchInterval, 10000); assert.equal(count, 1);
});

test('requirements lifecycle cancels the current private reads on background and navigation blur', () => {
  const state = hooks(); const cancelled = []; let focus, listener;
  const key = ['private', 'buyer', session.accountId, session.version, 'requirements', 'detail', id];
  const client = { cancelQueries: (options) => cancelled.push(options.queryKey) };
  const load = loader({ react: state.module, 'react-native': { AppState: { currentState: 'active', addEventListener: (_event, callback) => { listener = callback; return { remove() {} }; } } },
    'expo-router': { useFocusEffect: (callback) => { focus = callback; } }, '@tanstack/react-query': { useQueryClient: () => client },
    './requirements-queries': { requirementQuery: () => ({ queryKey: key }) } });
  const { useRequirementsActive } = load('src/features/buyer/use-requirements-active.ts');
  const render = () => state.render(() => useRequirementsActive(session, id), {});
  assert.equal(render(), false); const blur = focus(); assert.equal(render(), true);
  listener('background'); assert.equal(render(), false); listener('active'); assert.equal(render(), true); blur(); assert.equal(render(), false);
  assert.ok(cancelled.length >= 2); assert.ok(cancelled.every((value) => JSON.stringify(value) === JSON.stringify(key)));
});

test('older in-flight reads cannot overwrite a confirmed acceptance', async (t) => {
  const pending = deferred(), started = deferred();
  let reads = 0;
  const h = harness(t, async ({ method }) => { if (method === 'post') return { ...offer, status: 'accepted', conversationId }; if (++reads > 1) return requirement; started.resolve(); await pending.promise; return requirement; });
  const session = await h.signIn(); const key = h.requirementQuery(session, id).queryKey;
  h.client.setQueryData(key, requirement);
  const reading = h.client.fetchQuery(h.requirementQuery(session, id)).catch((error) => error); await started.promise;
  await h.changeRequirement(h.client, session, { action: 'accept', id, offerId });
  pending.resolve(); await reading;
  assert.equal(h.client.getQueryData(key).offers[0].status, 'accepted'); assert.equal(h.requests[0].signal.aborted, true);
});

test('fresh server status prevents accept/reject POSTs for a stale pending offer', async (t) => {
  const h = harness(t, () => ({ ...requirement, status: 'paused' })); const session = await h.signIn();
  h.client.setQueryData(h.requirementQuery(session, id).queryKey, requirement);
  const { RequirementStateChanged, requirementError } = h.load('src/features/buyer/requirements.ts');
  for (const action of ['accept', 'reject']) {
    const error = await h.changeRequirement(h.client, session, { action, id, offerId }).catch((e) => e);
    assert.ok(error instanceof RequirementStateChanged); assert.match(requirementError(error), /has changed/);
  }
  assert.ok(h.requests.every((request) => request.method === 'get'));
  assert.equal(h.client.getQueryState(h.requirementQuery(session, id).queryKey).isInvalidated, true);
});
