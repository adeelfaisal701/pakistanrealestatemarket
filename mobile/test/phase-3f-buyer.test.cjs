const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { QueryClient, QueryObserver } = require('@tanstack/react-query');
const { AxiosError } = require('axios');
const root = join(__dirname, '..');
const id = '507f1f77bcf86cd799439011', propertyId = '507f1f77bcf86cd799439012', conversationId = '507f1f77bcf86cd799439013', requirementId = '507f1f77bcf86cd799439014', offerId = '507f1f77bcf86cd799439015';
const createdAt = '2026-11-19T05:00:00.000Z', readAt = '2026-11-19T06:00:00.000Z';
const notification = { id, type: 'conversation_message', title: 'Agent replied', message: 'Please review this home.', createdAt, readAt: null, propertyId, conversationId };
const feed = (items = [notification], unreadCount = 240, total = 300) => ({ items, unreadCount, total });
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };
const tick = () => new Promise(setImmediate);
const compiled = new Map();
function loader(overrides = {}) {
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} }; modules.set(file, module);
    if (!compiled.has(file)) compiled.set(file, new Function('exports', 'require', 'module', ts.transpileModule(readFileSync(file, 'utf8'), { fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText));
    compiled.get(file)(module.exports, (name) => {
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
  const { apiClient } = load('src/lib/api-client.ts'), { useSession, onSignOut } = load('src/features/auth/session-store.ts');
  const sessions = load('src/features/buyer/session.ts');
  const off = onSignOut(() => client.removeQueries({ predicate: (query) => query.queryKey[0] === 'private' }));
  t.after(() => { off(); client.clear(); });
  apiClient.defaults.adapter = async (config) => {
    const request = { method: config.method, url: config.url, params: config.params, body: config.data && JSON.parse(config.data), auth: config.headers.get('Authorization'), signal: config.signal };
    requests.push(request);
    return { config, status: 200, statusText: 'OK', headers: {}, data: { success: true, data: await handler(request) } };
  };
  return { client, requests, load, useSession, ...sessions, ...load('src/features/buyer/notifications-queries.ts'), api: load('src/features/buyer/notifications-api.ts'),
    async signIn(accountId = 'buyer-a', role = 'buyer') {
      await useSession.getState().signIn({ user: { id: accountId, role, name: 'Buyer', email: 'buyer@example.test' }, accessToken: `mock-${accountId}` }, 'real-estate');
      return sessions.currentBuyerSession();
    } };
}

test('buyer list uses limit 100, server ordering and full-feed counts without pagination or Property Care requests', async (t) => {
  const h = harness(t, () => feed([notification, { ...notification, id: propertyId, createdAt: '2026-11-18T05:00:00.000Z' }])); const session = await h.signIn();
  const data = await h.client.fetchQuery(h.buyerNotificationsQuery(session));
  assert.deepEqual(data.items.map((item) => item.id), [id, propertyId]); assert.equal(data.unreadCount, 240); assert.equal(data.total, 300);
  assert.deepEqual(h.requests.map(({ method, url, params, auth }) => [method, url, params, auth]), [['get', '/buyer/notifications', { limit: 100 }, 'Bearer mock-buyer-a']]);
  assert.equal(h.buyerNotificationsQuery(session).queryKey.at(-1), 100);
});

test('empty, duplicate and malformed records do not invent content, dates or unread states', async (t) => {
  let data = feed([], 0, 0); const h = harness(t, () => data); await h.signIn(); const signal = new AbortController().signal;
  assert.deepEqual((await h.api.getBuyerNotifications(signal)).items, []);
  data = feed([notification, notification, { id: propertyId, title: 42, message: {}, createdAt: 'not a date', readAt: 'bad', type: 'care_quote', link: '/admin' }, { id: 'bad' }]);
  const result = await h.api.getBuyerNotifications(signal);
  assert.equal(result.items.length, 2); assert.equal(result.omittedItems, 1);
  const malformed = result.items[1];
  for (const key of ['title', 'message', 'type', 'createdAt', 'readAt', 'propertyId']) assert.equal(malformed[key], undefined);
  assert.equal(malformed.link, undefined); assert.equal(result.items[0].readAt, null);
});

test('invalid global counts fail instead of deriving a badge from a truncated list', async (t) => {
  let data; const h = harness(t, () => data); await h.signIn(); const signal = new AbortController().signal;
  for (const value of [feed([notification], undefined, 5), feed([notification], -1, 5), feed([notification], 6, 5), feed([notification], 0, 0), { items: 'bad', unreadCount: 0, total: 0 }]) {
    data = value; await assert.rejects(h.api.getBuyerNotifications(signal), /Invalid buyer notification feed/);
  }
});

test('single read PATCH and bulk POST send no body and validate confirmed response fields', async (t) => {
  let bad = false; const h = harness(t, ({ method }) => method === 'patch' ? { id: bad ? propertyId : id, readAt } : { updated: bad ? -1 : 9 }); await h.signIn();
  const signal = new AbortController().signal;
  assert.deepEqual(await h.api.markBuyerNotificationRead(id, signal), { id, readAt });
  assert.deepEqual(await h.api.markAllBuyerNotificationsRead(signal), { updated: 9 });
  assert.deepEqual(h.requests.map(({ method, url, body }) => [method, url, body]), [['patch', `/buyer/notifications/${id}/read`, undefined], ['post', '/buyer/notifications/read-all', undefined]]);
  bad = true; await assert.rejects(h.api.markBuyerNotificationRead(id, signal), /not confirmed/); await assert.rejects(h.api.markAllBuyerNotificationsRead(signal), /not confirmed/);
  const before = h.requests.length; await assert.rejects(h.api.markBuyerNotificationRead('bad', signal), /Invalid notification/); assert.equal(h.requests.length, before);
});

test('a confirmed single read uses the exact server timestamp and invalidates counts without guessing', async (t) => {
  const h = harness(t, () => ({ id, readAt })); const session = await h.signIn(); const key = h.buyerNotificationsKey(session);
  h.client.setQueryData(key, { ...feed(), omittedItems: 0 });
  const overview = h.load('src/features/buyer/queries.ts').buyerQueries(session).overview.queryKey;
  const preferences = h.load('src/features/buyer/queries.ts').buyerQueries(session).notifications.queryKey;
  h.client.setQueryData(overview, { newMatches: 10 }); h.client.setQueryData(preferences, { inApp: true, email: false });
  await h.readBuyerNotifications(h.client, session, id);
  assert.equal(h.client.getQueryData(key).items[0].readAt, readAt); assert.equal(h.client.getQueryData(key).unreadCount, 240);
  assert.equal(h.client.getQueryState(key).isInvalidated, true); assert.equal(h.client.getQueryState(overview).isInvalidated, true);
  assert.equal(h.client.getQueryState(preferences).isInvalidated, false);
});

test('bulk read re-fetches authoritative state, including newly unread records and partial modified counts', async (t) => {
  let changed = false;
  const h = harness(t, ({ method }) => {
    if (method === 'post') { changed = true; return { updated: 1 }; }
    return changed ? feed([{ ...notification, readAt }], 239, 301) : feed();
  });
  const session = await h.signIn(); const observer = new QueryObserver(h.client, h.buyerNotificationsQuery(session)); const off = observer.subscribe(() => {}); t.after(off);
  await observer.refetch(); await h.readBuyerNotifications(h.client, session);
  const data = observer.getCurrentResult().data;
  assert.equal(data.unreadCount, 239); assert.equal(data.total, 301); assert.equal(data.items[0].readAt, readAt);
  assert.equal(h.requests.filter((r) => r.method === 'post').length, 1); assert.equal(h.requests.filter((r) => r.method === 'get').length, 2);
});

test('bulk success without an active list invents neither timestamps nor unread zero', async (t) => {
  const h = harness(t, () => ({ updated: 1 })); const session = await h.signIn(); const key = h.buyerNotificationsKey(session);
  h.client.setQueryData(key, { ...feed(), omittedItems: 0 }); await h.readBuyerNotifications(h.client, session);
  assert.equal(h.client.getQueryData(key).items[0].readAt, null); assert.equal(h.client.getQueryData(key).unreadCount, 240); assert.equal(h.client.getQueryState(key).isInvalidated, true);
});

test('failed single and bulk writes leave cached read state and counts unchanged', async (t) => {
  const h = harness(t, () => { throw new Error('server stack'); }); const session = await h.signIn(); const key = h.buyerNotificationsKey(session); const current = { ...feed(), omittedItems: 0 };
  h.client.setQueryData(key, current);
  for (const notificationId of [id, undefined]) { await assert.rejects(h.readBuyerNotifications(h.client, session, notificationId)); assert.deepEqual(h.client.getQueryData(key), current); }
});

test('concurrent single and bulk requests are gated across notification surfaces', async (t) => {
  const pending = deferred(), started = deferred(); const h = harness(t, async () => { started.resolve(); await pending.promise; return { id, readAt }; }); const session = await h.signIn();
  const saving = h.readBuyerNotifications(h.client, session, id); await started.promise;
  await assert.rejects(h.readBuyerNotifications(h.client, session, id), /already in progress/); await assert.rejects(h.readBuyerNotifications(h.client, session), /already in progress/);
  assert.equal(h.requests.length, 1); pending.resolve(); await saving;
});

test('property notification types resolve only validated property references', () => {
  const { notificationDestination, notificationHref } = loader()('src/features/buyer/notifications.ts');
  for (const type of ['saved_search_match', 'property_published', 'price_changed', 'availability_changed']) {
    assert.deepEqual(notificationDestination({ ...notification, type }), { kind: 'property', propertyId });
    assert.deepEqual(notificationHref({ ...notification, type }, 7), { pathname: '/property/[id]', params: { id: propertyId } });
  }
});

test('conversation messages prefer their conversation reference over the included property', () => {
  const { notificationDestination, notificationHref } = loader()('src/features/buyer/notifications.ts');
  assert.deepEqual(notificationDestination(notification), { kind: 'conversation', conversationId });
  assert.deepEqual(notificationHref(notification, 7), { pathname: '/buyer', params: { view: 'conversation', id: conversationId, buyerSession: '7' } });
});

test('requirement offers resolve to offer details or a valid owning requirement fallback', () => {
  const { notificationDestination, notificationHref } = loader()('src/features/buyer/notifications.ts');
  const item = { ...notification, type: 'requirement_offer', requirementId, offerId };
  assert.deepEqual(notificationDestination(item), { kind: 'offer', requirementId, offerId });
  assert.deepEqual(notificationHref(item, 8).params, { view: 'offer', id: requirementId, offerId, buyerSession: '8' });
  assert.deepEqual(notificationHref({ ...item, offerId: undefined }, 8).params, { view: 'requirement', id: requirementId, buyerSession: '8' });
});

test('unsupported types and malformed metadata never fabricate destinations or parse notification text', () => {
  const { notificationHref } = loader()('src/features/buyer/notifications.ts');
  for (const item of [
    { ...notification, type: 'care_quote', link: '/technician', entityId: id },
    { ...notification, type: undefined, title: `Open /property/${propertyId}`, message: conversationId },
    { ...notification, conversationId: [conversationId] }, { ...notification, conversationId: { id: conversationId } },
    { ...notification, conversationId: '/admin' }, { ...notification, conversationId: undefined },
    { ...notification, type: 'requirement_offer', requirementId: undefined, offerId },
    { ...notification, type: 'price_changed', propertyId: '../admin' },
  ]) assert.equal(notificationHref(item, 1), undefined);
});

test('old list and read responses abort on account switch and cannot update a new buyer cache', async (t) => {
  const pending = deferred(), started = deferred(); let count = 0;
  const h = harness(t, async ({ method }) => { if (++count === 2) started.resolve(); await pending.promise; return method === 'get' ? feed() : { id, readAt }; });
  const a = await h.signIn(); const read = h.client.fetchQuery(h.buyerNotificationsQuery(a)).catch((e) => e);
  const write = h.readBuyerNotifications(h.client, a, id).catch((e) => e); await started.promise;
  const b = await h.signIn('buyer-b'); assert.ok(h.requests.every((r) => r.signal.aborted)); pending.resolve();
  assert.ok(await read instanceof Error); assert.ok(await write instanceof Error);
  assert.notDeepEqual(h.buyerNotificationsKey(a), h.buyerNotificationsKey(b)); assert.equal(h.client.getQueryData(h.buyerNotificationsKey(b)), undefined); assert.equal(h.client.getQueryData(h.buyerNotificationsKey(a)), undefined);
});

test('sign-out clears private notifications; non-buyer sessions cannot issue buyer reads', async (t) => {
  const h = harness(t, () => feed()); const a = await h.signIn(); await h.client.fetchQuery(h.buyerNotificationsQuery(a));
  await h.useSession.getState().signOut(); assert.equal(h.client.getQueryCache().getAll().length, 0);
  for (const role of ['agent', 'technician']) assert.equal(await h.signIn(`mock-${role}`, role), undefined);
  await assert.rejects(h.signIn('mock-admin', 'admin'), /cannot be used/);
  await assert.rejects(h.buyerRequest(a, async () => feed()), /cancelled/);
});

test('an older pending GET cannot overwrite a confirmed read timestamp', async (t) => {
  const pending = deferred(), started = deferred(); const h = harness(t, async ({ method }) => { if (method === 'patch') return { id, readAt }; started.resolve(); await pending.promise; return feed(); });
  const session = await h.signIn(); const key = h.buyerNotificationsKey(session); h.client.setQueryData(key, { ...feed(), omittedItems: 0 });
  const reading = h.client.fetchQuery(h.buyerNotificationsQuery(session)).catch((e) => e); await started.promise;
  await h.readBuyerNotifications(h.client, session, id); pending.resolve(); await reading;
  assert.equal(h.client.getQueryData(key).items[0].readAt, readAt); assert.equal(h.requests[0].signal.aborted, true);
});

const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }) };
const native = new Proxy({ StyleSheet: { create: (value) => value } }, { get: (o, k) => o[k] ?? k });
function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((node) => nodes(node, predicate));
  if (!tree?.props) return [];
  return [...(predicate(tree) ? [tree] : []), ...Object.values(tree.props).flatMap((value) => nodes(value, predicate))];
}
function hooks() {
  const states = [], effects = []; let cursor = 0, queued = [];
  return { module: {
    useState(value) { const slot = cursor++; if (!(slot in states)) states[slot] = typeof value === 'function' ? value() : value; return [states[slot], (value) => { states[slot] = typeof value === 'function' ? value(states[slot]) : value; }]; },
    useRef(value) { const slot = cursor++; return states[slot] ??= { current: value }; },
    useEffect(fn, deps) { const slot = cursor++; if (!effects[slot] || deps.some((v, i) => v !== effects[slot].deps[i])) queued.push(() => { effects[slot]?.cleanup?.(); effects[slot] = { deps, cleanup: fn() }; }); },
    useCallback(fn) { return fn; },
  }, render(fn, props) { cursor = 0; queued = []; const tree = fn(props); queued.forEach((fn) => fn()); return tree; }, unmount() { effects.forEach((effect) => effect?.cleanup?.()); } };
}
const ui = { 'react/jsx-runtime': jsx, 'react-native': native, 'lucide-react-native': new Proxy({}, { get: (_o, key) => key }),
  '@/components/marketplace/DiscoveryScreen': { DiscoveryScreen: 'DiscoveryScreen' },
  '@/components/marketplace/QueryStates': { QueryEmpty: 'QueryEmpty', QueryLoading: 'QueryLoading', QueryError: 'QueryError', RefreshWarning: 'RefreshWarning' },
  '@/components/ui/Button': { Button: 'Button' }, '@/components/ui/Notice': { Notice: 'Notice' },
  '@/features/buyer/session': { isCurrentBuyerSession: () => true }, '@/features/buyer/use-notifications-active': { useNotificationsActive: () => true },
};
const session = { accountId: 'buyer-a', version: 9 };
function screenHarness(overrides = {}) {
  const state = hooks(), pushes = [], writes = []; const query = { data: { ...feed(), omittedItems: 0 }, refetch() { query.refreshes = (query.refreshes ?? 0) + 1; } }; let options;
  const load = loader({ ...ui, react: state.module,
    'expo-router': { useRouter: () => ({ push: (href) => pushes.push(href) }) },
    '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: (value) => { options = value; return query; } },
    '@/features/buyer/notifications-queries': { buyerNotificationsQuery: () => ({}), readBuyerNotifications: async (_c, _s, id) => { writes.push(id); return id ? { id, readAt } : { updated: 1 }; } },
    ...overrides });
  const { BuyerNotifications } = load('src/components/buyer/BuyerNotifications.tsx');
  const render = () => state.render(BuyerNotifications, { session });
  const list = () => nodes(render(), (n) => n.type === 'FlatList')[0];
  const card = (item = notification) => { const child = list().props.renderItem({ item }); return child.type(child.props); };
  return { state, pushes, writes, query, load, render, list, card, options: () => options };
}

test('notification screen supports loading, empty, error/retry, pull refresh and fixed-list truncation', () => {
  const h = screenHarness(); h.query.data = undefined; h.query.isPending = true;
  assert.equal(nodes(h.render(), (n) => n.type === 'QueryLoading').length, 1);
  h.query.isPending = false; h.query.isError = true; h.query.error = new AxiosError('private stack');
  const error = nodes(h.render(), (n) => n.type === 'QueryError')[0]; assert.doesNotMatch(error.props.message, /private stack/); error.props.onRetry(); assert.equal(h.query.refreshes, 1);
  h.query.isError = false; h.query.data = { ...feed([], 0, 0), omittedItems: 0 };
  assert.equal(nodes(h.render(), (n) => n.type === 'QueryEmpty').length, 1);
  h.query.data = { ...feed(), omittedItems: 0 }; const list = h.list();
  assert.match(list.props.ListFooterComponent.props.children.join(''), /1 of 300/);
  assert.equal(list.props.onEndReached, undefined); assert.equal(h.options().refetchInterval, undefined);
  list.props.refreshControl.props.onRefresh(); assert.equal(h.query.refreshes, 2);
  h.query.isFetching = true; list.props.refreshControl.props.onRefresh(); assert.equal(h.query.refreshes, 2);
});

test('read/unread/unknown labels and border treatment remain accessible without invented timestamps', () => {
  const h = screenHarness();
  assert.equal(nodes(h.card(), (n) => n.props.children === 'Unread').length, 1);
  assert.equal(h.card().props.style[1].borderLeftWidth, 4);
  assert.equal(nodes(h.card({ ...notification, readAt }), (n) => n.props.children === 'Read').length, 1);
  assert.equal(nodes(h.card({ ...notification, readAt: undefined }), (n) => n.props.children === 'Read status unavailable').length, 1);
  assert.equal(nodes(h.card({ ...notification, readAt: undefined }), (n) => n.props.label === 'Mark as read').length, 0);
  const unknown = h.card({ id, readAt: undefined });
  assert.equal(nodes(unknown, (n) => n.props.children === 'Notification content is unavailable.').length, 1);
  assert.equal(nodes(unknown, (n) => n.props.label === 'View related item').length, 0);
});

test('opening a supported related item uses buyer session context and does not implicitly mark it read', () => {
  const h = screenHarness(); nodes(h.card(), (n) => n.props.label === 'View related item')[0].props.onPress();
  assert.deepEqual(h.pushes[0].params, { view: 'conversation', id: conversationId, buyerSession: '9' }); assert.deepEqual(h.writes, []);
  const noTarget = h.card({ ...notification, type: undefined });
  assert.equal(nodes(noTarget, (n) => n.props.label === 'View related item').length, 0);
  assert.equal(nodes(noTarget, (n) => n.props.children === notification.message).length, 1);
});

test('single and bulk UI controls wait for server confirmation and block rapid repeated taps', async () => {
  const pending = deferred(), writes = [];
  const h = screenHarness({ '@/features/buyer/notifications-queries': { buyerNotificationsQuery: () => ({}), readBuyerNotifications: async (_c, _s, id) => { writes.push(id); await pending.promise; return { id, readAt }; } } });
  const mark = nodes(h.card(), (n) => n.props.label === 'Mark as read')[0].props.onPress;
  mark(); mark(); assert.deepEqual(writes, [id]);
  assert.equal(nodes(h.card(), (n) => n.props.label === 'Mark as read')[0].props.loading, true);
  nodes(h.render(), (n) => n.props.label === 'Mark all as read')[0].props.onPress(); assert.equal(writes.length, 1);
  assert.equal(nodes(h.card(), (n) => n.props.children === 'Unread').length, 1);
  pending.resolve(); await tick();
  assert.equal(nodes(h.render(), (n) => n.type === 'Notice' && n.props.children === 'Read status saved.').length, 1);
  assert.equal(nodes(h.render(), (n) => n.props.label === 'Mark all as read')[0].props.disabled, false);
});

test('failed notification actions show a safe error and leave the supplied unread data untouched', async () => {
  const h = screenHarness({ '@/features/buyer/notifications-queries': { buyerNotificationsQuery: () => ({}), readBuyerNotifications: async () => { throw new Error('sensitive stack'); } } });
  nodes(h.card(), (n) => n.props.label === 'Mark as read')[0].props.onPress(); await tick();
  assert.equal(nodes(h.card(), (n) => n.props.children === 'Unread').length, 1);
  assert.doesNotMatch(JSON.stringify(h.render()), /sensitive stack/); assert.equal(h.query.data.unreadCount, 240);
});

test('mark all has no extra confirmation and refresh failures retain last known authoritative data', async () => {
  const h = screenHarness(); nodes(h.render(), (n) => n.props.label === 'Mark all as read')[0].props.onPress(); await tick();
  assert.deepEqual(h.writes, [undefined]);
  h.query.isError = true; h.query.error = new AxiosError('Network');
  assert.equal(h.list().props.data[0].id, id); assert.equal(nodes(h.render(), (n) => n.type === 'RefreshWarning').length, 1);
  h.query.error = new AxiosError('No access', '', undefined, undefined, { status: 403 });
  assert.equal(nodes(h.render(), (n) => n.type === 'FlatList').length, 0);
});

test('dashboard entry uses the global backend count, including zero, and hides unavailable counts', () => {
  const h = screenHarness(); const { BuyerNotificationEntry } = h.load('src/components/buyer/BuyerNotificationEntry.tsx'); let opened = 0;
  const render = () => h.state.render(BuyerNotificationEntry, { session, onOpen: () => opened++ });
  assert.equal(render().props.label, 'Notifications · 240 unread'); render().props.onPress(); assert.equal(opened, 1);
  h.query.data = { ...feed([], 0, 300), omittedItems: 0 }; assert.equal(render().props.label, 'Notifications · 0 unread');
  h.query.isError = true; assert.equal(render().props.label, 'Notifications');
  h.query.isError = false; h.query.data = undefined; assert.equal(render().props.label, 'Notifications');
});

test('inactive or old-session notification screens cannot write, refresh or navigate', () => {
  let active = true, current = true;
  const h = screenHarness({ '@/features/buyer/use-notifications-active': { useNotificationsActive: () => active }, '@/features/buyer/session': { isCurrentBuyerSession: () => current } });
  current = false;
  nodes(h.card(), (n) => n.props.label === 'View related item')[0].props.onPress(); nodes(h.card(), (n) => n.props.label === 'Mark as read')[0].props.onPress();
  assert.deepEqual(h.pushes, []); assert.deepEqual(h.writes, []);
  current = true; active = false; h.list().props.refreshControl.props.onRefresh();
  assert.equal(h.options().enabled, false); assert.equal(h.query.refreshes, undefined);
  nodes(h.card(), (n) => n.props.label === 'View related item')[0].props.onPress(); assert.deepEqual(h.pushes, []);
});

test('late old-session read completions do not show a new-account success message', async () => {
  const pending = deferred(); let current = true;
  const h = screenHarness({ '@/features/buyer/session': { isCurrentBuyerSession: () => current },
    '@/features/buyer/notifications-queries': { buyerNotificationsQuery: () => ({}), readBuyerNotifications: async () => { await pending.promise; return { id, readAt }; } } });
  nodes(h.card(), (n) => n.props.label === 'Mark as read')[0].props.onPress(); current = false; pending.resolve(); await tick();
  assert.equal(nodes(h.render(), (n) => n.type === 'Notice').length, 0);
});

test('focus and app lifecycle refresh by enabling queries and cancel the buyer notification scope on blur/background', () => {
  const state = hooks(); const cancelled = []; let focus, listener; let removed = false;
  const key = ['private', 'buyer', session.accountId, session.version, 'real-estate-notifications', 100]; const client = { cancelQueries: (options) => cancelled.push(options.queryKey) };
  const load = loader({ react: state.module, 'react-native': { AppState: { currentState: 'active', addEventListener: (_event, fn) => { listener = fn; return { remove() { removed = true; } }; } } },
    'expo-router': { useFocusEffect: (fn) => { focus = fn; } }, '@tanstack/react-query': { useQueryClient: () => client }, './notifications-queries': { buyerNotificationsKey: () => key } });
  const { useNotificationsActive } = load('src/features/buyer/use-notifications-active.ts'); const render = () => state.render(() => useNotificationsActive(session), {});
  assert.equal(render(), false); const blur = focus(); assert.equal(render(), true); listener('background'); assert.equal(render(), false); listener('active'); assert.equal(render(), true);
  blur(); assert.equal(render(), false); assert.ok(cancelled.length >= 2); assert.ok(cancelled.every((value) => JSON.stringify(value) === JSON.stringify(key)));
  state.unmount(); assert.equal(removed, true);
});

test('dashboard and buyer navigation preserve protection and all previous destinations', () => {
  const source = readFileSync(join(root, 'src/app/buyer/index.tsx'), 'utf8');
  assert.match(source, /if \(view === 'notifications'\) return <BuyerNotifications key=\{session.version\} session=\{session\}/);
  const layout = readFileSync(join(root, 'src/app/_layout.tsx'), 'utf8');
  assert.match(layout, /Stack\.Protected guard=\{role === 'buyer'\}>\s*<Stack\.Screen name="buyer\/index"/);
  const { buyerHref } = loader()('src/features/buyer/routes.ts'); assert.deepEqual(buyerHref('notifications'), { pathname: '/buyer', params: { view: 'notifications' } });
  const dashboard = readFileSync(join(root, 'src/components/buyer/BuyerDashboard.tsx'), 'utf8');
  for (const view of ['saved-properties', 'saved-searches', 'recommendations', 'inquiries', 'inbox', 'requirements', 'received-offers', 'notifications']) assert.ok(dashboard.includes(`onOpen('${view}')`));
});
