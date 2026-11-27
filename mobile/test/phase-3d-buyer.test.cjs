const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { QueryClient, InfiniteQueryObserver } = require('@tanstack/react-query');
const { AxiosError } = require('axios');

const root = join(__dirname, '..');
const id = '507f1f77bcf86cd799439011';
const propertyId = '507f1f77bcf86cd799439012';
const messageId = '507f1f77bcf86cd799439013';
const olderId = '507f1f77bcf86cd799439010';
const uuid = '12345678-1234-4123-8123-123456789012';
const timestamp = '2026-11-19T05:00:00.000Z';
const message = { id: messageId, conversationId: id, senderType: 'buyer', content: 'Hello', createdAt: timestamp, readAt: null, deliveryStatus: 'sent' };
const inquiry = { id, propertyId, status: 'active', latestMessagePreview: 'Hello', latestMessageSender: 'buyer', lastMessageAt: timestamp, unreadMessages: 2,
  property: { id: propertyId, title: 'Garden House', location: { city: 'Lahore', area: 'Bahria' }, price: 500 } };
const page = (messages = [message]) => ({ messages, hasMore: false, nextBefore: null });
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done; }); return { promise, resolve }; };
const tick = () => new Promise(setImmediate);

function loader(overrides = {}) {
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} }; modules.set(file, module);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), { fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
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
  const storage = new Map(); const requests = [];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const load = loader({ '@/config/env': { API_BASE_URL: 'https://example.test/api/v1', API_ORIGIN: 'https://example.test' },
    'expo-secure-store': { getItemAsync: async (key) => storage.get(key) ?? null, setItemAsync: async (key, value) => storage.set(key, value), deleteItemAsync: async (key) => storage.delete(key) } });
  const { apiClient } = load('src/lib/api-client.ts');
  const { useSession, onSignOut } = load('src/features/auth/session-store.ts');
  const sessions = load('src/features/buyer/session.ts');
  const off = onSignOut(() => client.removeQueries({ predicate: (query) => query.queryKey[0] === 'private' }));
  t.after(() => { off(); client.clear(); });
  apiClient.defaults.adapter = async (config) => {
    const request = { method: config.method, url: config.url, params: config.params, body: config.data && JSON.parse(config.data), signal: config.signal, auth: config.headers.get('Authorization') };
    requests.push(request);
    return { config, status: 200, statusText: 'OK', headers: {}, data: { success: true, data: await handler(request) } };
  };
  return { client, load, requests, useSession, ...sessions, ...load('src/features/buyer/messaging-queries.ts'),
    async signIn(accountId = 'buyer-a', role = 'buyer') {
      await useSession.getState().signIn({ user: { id: accountId, role, name: 'Buyer', email: 'buyer@example.test' }, accessToken: `mock-${accountId}` }, 'real-estate');
      return sessions.currentBuyerSession();
    } };
}

test('inquiries and inbox share the buyer endpoint without search or pagination; missing references remain optional', async (t) => {
  const h = harness(t, () => [inquiry, { id: propertyId, propertyId: 'null' }]);
  const session = await h.signIn();
  const data = await h.client.fetchQuery(h.inquiriesQuery(session));
  assert.deepEqual(data.map((item) => item.id), [id, propertyId]);
  assert.equal(data[0].unreadMessages, 2);
  assert.equal(data[1].propertyId, undefined);
  assert.equal(data[1].property, undefined);
  assert.equal(data[1].status, undefined);
  assert.equal(data[1].unreadMessages, undefined);
  assert.deepEqual(h.requests.map(({ method, url, params, auth }) => ({ method, url, params, auth })), [{ method: 'get', url: '/buyer/inquiries', params: undefined, auth: 'Bearer mock-buyer-a' }]);
});

test('conversation details use the actual ID and preserve the server status', async (t) => {
  const h = harness(t, () => ({ ...inquiry, status: 'closed' }));
  const session = await h.signIn();
  const result = await h.client.fetchQuery(h.conversationQuery(session, id));
  assert.equal(result.status, 'closed');
  assert.equal(h.requests[0].url, `/buyer/conversations/${id}`);
  const api = h.load('src/features/buyer/messaging-api.ts');
  await assert.rejects(api.getBuyerConversation('bad', new AbortController().signal), /Invalid conversation/);
  assert.equal(h.requests.length, 1);
});

test('messages order chronologically, deduplicate IDs and paginate with the exact server cursor', async (t) => {
  const older = { ...message, id: olderId, senderType: 'agent', createdAt: '2026-11-18T05:00:00.000Z' };
  const cursor = `${timestamp}|${messageId}`;
  const h = harness(t, ({ params }) => params.before ? page([older, message]) : { messages: [message, message], hasMore: true, nextBefore: cursor });
  const session = await h.signIn();
  const observer = new InfiniteQueryObserver(h.client, h.messagesQuery(session, id));
  await observer.refetch();
  await observer.fetchNextPage();
  const data = observer.getCurrentResult().data;
  assert.deepEqual(data.pages[0].messages.map((item) => item.id), [messageId]);
  assert.deepEqual(h.requests.map(({ params }) => params), [{ limit: 30 }, { limit: 30, before: cursor }]);
  const { orderedMessages } = h.load('src/features/buyer/messaging.ts');
  assert.deepEqual(orderedMessages(data.pages.flatMap((item) => item.messages)).map((item) => item.id), [olderId, messageId]);
  assert.equal(observer.getCurrentResult().hasNextPage, false);
});

test('invalid responses, mismatched conversation IDs and malformed cursors fail safely', async (t) => {
  let response = { ...page(), nextBefore: 'bad' };
  const h = harness(t, () => response);
  await h.signIn();
  const api = h.load('src/features/buyer/messaging-api.ts'); const signal = new AbortController().signal;
  await assert.rejects(api.getBuyerMessages(id, signal), /Invalid message page/);
  response = page([{ ...message, conversationId: propertyId }]);
  await assert.rejects(api.getBuyerMessages(id, signal), /Invalid message response/);
  response = { ...inquiry, id: propertyId };
  await assert.rejects(api.getBuyerConversation(id, signal), /Invalid conversation response/);
  const count = h.requests.length;
  await assert.rejects(api.getBuyerMessages(id, signal, 'garbage'), /Invalid message cursor/);
  assert.equal(h.requests.length, count);
});

test('message validation enforces non-whitespace and 2000 characters; POST uses the supported UUID payload', async (t) => {
  const h = harness(t, () => message); await h.signIn();
  const api = h.load('src/features/buyer/messaging-api.ts'); const signal = new AbortController().signal;
  for (const content of ['', ' \n ', 'x'.repeat(2001)]) await assert.rejects(api.sendBuyerMessage(id, { content, idempotencyKey: uuid }, signal), /Invalid message/);
  await assert.rejects(api.sendBuyerMessage(id, { content: 'Hello', idempotencyKey: 'bad' }, signal));
  assert.equal(h.requests.length, 0);
  assert.equal((await api.sendBuyerMessage(id, { content: ' Hello ', idempotencyKey: uuid }, signal)).id, messageId);
  assert.deepEqual(h.requests[0].body, { content: 'Hello', idempotencyKey: uuid });
  assert.equal(h.requests[0].method, 'post');
  assert.equal(h.requests[0].url, `/buyer/conversations/${id}/messages`);
  const { messageContent } = h.load('src/features/buyer/messaging.ts');
  assert.equal(messageContent('x'.repeat(2000)).content.length, 2000);
});

test('successful sends reconcile confirmed IDs without duplicates and invalidate only relevant private data', async (t) => {
  const h = harness(t, () => message); const session = await h.signIn();
  const key = h.messagesQuery(session, id).queryKey;
  const cache = { pages: [page(), page([message])], pageParams: [undefined, `${timestamp}|${messageId}`] };
  h.client.setQueryData(key, cache);
  const listKey = h.inquiriesQuery(session).queryKey;
  h.client.setQueryData(listKey, [inquiry]);
  const overviewKey = h.load('src/features/buyer/queries.ts').buyerQueries(session).overview.queryKey;
  h.client.setQueryData(overviewKey, { unreadMessages: 2 });
  const other = h.messagesQuery(session, propertyId).queryKey;
  h.client.setQueryData(other, { pages: [page([])], pageParams: [undefined] });
  await h.postBuyerMessage(h.client, session, id, { content: 'Hello', idempotencyKey: uuid });
  assert.deepEqual(h.client.getQueryData(key).pages.flatMap((p) => p.messages).map((m) => m.id), [messageId]);
  assert.equal(h.client.getQueryState(key).isInvalidated, true);
  assert.equal(h.client.getQueryState(listKey).isInvalidated, true);
  assert.equal(h.client.getQueryState(overviewKey).isInvalidated, true);
  assert.equal(h.client.getQueryState(other).isInvalidated, false);
});

test('rapid sends are blocked across surfaces and a rejected POST never enters the cache', async (t) => {
  const pending = deferred(); const started = deferred();
  const h = harness(t, async () => { started.resolve(); await pending.promise; throw new Error('Server failure'); });
  const session = await h.signIn(); const key = h.messagesQuery(session, id).queryKey;
  h.client.setQueryData(key, { pages: [page([])], pageParams: [undefined] });
  const sending = h.postBuyerMessage(h.client, session, id, { content: 'Hello', idempotencyKey: uuid }).catch((error) => error);
  await started.promise;
  await assert.rejects(h.postBuyerMessage(h.client, session, id, { content: 'Hello', idempotencyKey: uuid }), /already sending/);
  assert.equal(h.requests.length, 1);
  pending.resolve(); assert.ok(await sending instanceof Error);
  assert.deepEqual(h.client.getQueryData(key).pages[0].messages, []);
});

test('messages GET confirmation triggers unread re-fetches without simulating read receipts', async (t) => {
  const h = harness(t, () => page()); const session = await h.signIn();
  const listKey = h.inquiriesQuery(session).queryKey;
  h.client.setQueryData(listKey, [inquiry]);
  await h.client.fetchInfiniteQuery(h.messagesQuery(session, id));
  h.refreshBuyerUnread(h.client, session);
  assert.equal(h.client.getQueryState(listKey).isInvalidated, true);
  assert.equal(h.client.getQueryData(listKey)[0].unreadMessages, 2);
  assert.equal(h.client.getQueryData(h.messagesQuery(session, id).queryKey).pages[0].messages[0].readAt, null);
  assert.deepEqual(h.requests.map((r) => r.url), [`/buyer/conversations/${id}/messages`]);
});

test('account switches abort detail, inbox, messages and sends; late responses cannot populate another account', async (t) => {
  const pending = deferred(); const allStarted = deferred(); let count = 0;
  const h = harness(t, async ({ method, url }) => {
    if (++count === 4) allStarted.resolve();
    await pending.promise;
    return method === 'post' ? message : url.endsWith('messages') ? page() : url.endsWith('inquiries') ? [inquiry] : inquiry;
  });
  const a = await h.signIn();
  const queries = [h.inquiriesQuery(a), h.conversationQuery(a, id), h.messagesQuery(a, id)];
  const reads = queries.map((query, i) => (i === 2 ? h.client.fetchInfiniteQuery(query) : h.client.fetchQuery(query)).catch((error) => error));
  const writing = h.postBuyerMessage(h.client, a, id, { content: 'Hello', idempotencyKey: uuid }).catch((error) => error);
  await allStarted.promise;
  const b = await h.signIn('buyer-b');
  assert.ok(h.requests.every((request) => request.signal.aborted));
  pending.resolve();
  assert.ok((await Promise.all([...reads, writing])).every((value) => value instanceof Error));
  for (const query of queries) assert.equal(h.client.getQueryData(query.queryKey), undefined);
  assert.notDeepEqual(h.messagesQuery(a, id).queryKey, h.messagesQuery(b, id).queryKey);
  assert.equal(h.client.getQueryData(h.messagesQuery(b, id).queryKey), undefined);
});

test('sign-out clears private messaging caches and agent accounts cannot become buyer sessions', async (t) => {
  const h = harness(t, () => [inquiry]); const a = await h.signIn();
  await h.client.fetchQuery(h.inquiriesQuery(a));
  h.client.setQueryData(h.messagesQuery(a, id).queryKey, { pages: [page()], pageParams: [undefined] });
  await h.useSession.getState().signOut();
  assert.equal(h.currentBuyerSession(), undefined);
  assert.equal(h.client.getQueryCache().getAll().length, 0);
  assert.equal(await h.signIn('agent-a', 'agent'), undefined);
  await assert.rejects(h.buyerRequest(a, async () => inquiry), /cancelled/);
});

const jsx = { jsx: (type, props, key) => ({ type, props, key }), jsxs: (type, props, key) => ({ type, props, key }) };
const native = new Proxy({ StyleSheet: { create: (value) => value }, Platform: { OS: 'android' }, AppState: { currentState: 'active' } }, { get: (obj, key) => obj[key] ?? key });
const ui = { 'react/jsx-runtime': jsx, 'react-native': native,
  '@/components/buyer/BuyerNotifications': { BuyerNotifications: 'BuyerNotifications' },
  '@/components/buyer/BuyerNotificationEntry': { BuyerNotificationEntry: 'BuyerNotificationEntry' },
  '@/components/buyer/BuyerRequirements': { BuyerRequirements: 'BuyerRequirements', BuyerRequirementRoute: 'BuyerRequirementRoute' },
  '@/lib/api-client': { getApiErrorMessage: () => 'Unable to complete this request.' },
  '@/components/marketplace/DiscoveryScreen': { DiscoveryScreen: 'DiscoveryScreen' },
  '@/components/marketplace/QueryStates': { QueryLoading: 'QueryLoading', QueryEmpty: 'QueryEmpty', QueryError: 'QueryError', RefreshWarning: 'RefreshWarning' },
  '@/components/ui/Button': { Button: 'Button' }, '@/components/ui/Notice': { Notice: 'Notice' },
};
function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((node) => nodes(node, predicate));
  if (!tree?.props) return [];
  return [...(predicate(tree) ? [tree] : []), ...Object.values(tree.props).flatMap((value) => nodes(value, predicate))];
}
function hooks() {
  const states = []; const effects = []; let cursor = 0; let queued = [];
  return {
    module: {
      useState(value) { const slot = cursor++; if (!(slot in states)) states[slot] = typeof value === 'function' ? value() : value;
        return [states[slot], (value) => { states[slot] = typeof value === 'function' ? value(states[slot]) : value; }]; },
      useRef(value) { const slot = cursor++; return states[slot] ??= { current: value }; },
      useCallback(fn) { return fn; },
      useEffect(fn, deps) { const slot = cursor++; if (!effects[slot] || deps.some((value, i) => value !== effects[slot].deps[i])) queued.push(() => { effects[slot]?.cleanup?.(); effects[slot] = { deps, cleanup: fn() }; }); },
    },
    render(fn, props) { cursor = 0; queued = []; const tree = fn(props); queued.forEach((effect) => effect()); return tree; },
    unmount() { effects.forEach((effect) => effect?.cleanup?.()); },
  };
}
function uiHarness(overrides = {}) {
  const state = hooks(); const pushes = [];
  const load = loader({ ...ui, react: state.module, 'expo-router': { useRouter: () => ({ push: (href) => pushes.push(href) }) },
    '@/features/buyer/messaging-queries': { inquiriesQuery: (session) => ({ queryKey: ['private', 'buyer', session.accountId, session.version, 'messaging', 'inquiries'] }) },
    '@/features/buyer/use-messaging-active': { useMessagingActive: () => true },
    '@/features/buyer/session': { isCurrentBuyerSession: () => true }, ...overrides });
  return { load, state, pushes };
}

test('inquiry/inbox UI covers loading, error, retry, empty, refresh and correct relationship navigation', () => {
  let refreshes = 0; let options;
  const query = { isPending: true, refetch() { refreshes++; } };
  const h = uiHarness({ '@tanstack/react-query': { queryOptions: (value) => value, useQuery: (value) => { options = value; return query; } } });
  const { BuyerInquiries } = h.load('src/components/buyer/BuyerInquiries.tsx');
  const session = { accountId: 'a', version: 1 };
  const render = (inbox = false) => h.state.render(BuyerInquiries, { session, inbox });
  assert.equal(nodes(render(), (n) => n.type === 'QueryLoading').length, 1);
  assert.equal(options.refetchInterval, 5000);
  Object.assign(query, { isPending: false, isError: true, error: new AxiosError('stack trace') });
  const error = nodes(render(), (n) => n.type === 'QueryError')[0]; error.props.onRetry();
  assert.equal(refreshes, 1); assert.doesNotMatch(error.props.message, /stack trace/);
  Object.assign(query, { isError: false, data: [] });
  assert.equal(nodes(render(true), (n) => n.type === 'QueryEmpty')[0].props.message, 'Your inbox is empty.');
  Object.assign(query, { data: [inquiry] });
  const list = nodes(render(), (n) => n.type === 'FlatList')[0];
  const card = list.props.renderItem({ item: inquiry }); const body = card.type(card.props);
  nodes(body, (n) => n.props.label === 'Continue conversation')[0].props.onPress();
  nodes(body, (n) => n.props.label === 'View property')[0].props.onPress();
  assert.deepEqual(h.pushes[0].params, { view: 'conversation', id, buyerSession: '1' });
  assert.equal(h.pushes[1].params.id, propertyId);
  assert.equal(nodes(body, (n) => n.props.accessibilityLabel === '2 unread messages').length, 1);
  const missing = list.props.renderItem({ item: { id } });
  const missingBody = missing.type(missing.props);
  assert.equal(nodes(missingBody, (n) => n.props.label === 'View property').length, 0);
  assert.equal(nodes(missingBody, (n) => n.props.accessibilityLabel?.includes('unread')).length, 0);
  list.props.refreshControl.props.onRefresh(); assert.equal(refreshes, 2);
  query.isFetching = true; list.props.refreshControl.props.onRefresh(); assert.equal(refreshes, 2);
});

function conversationUI({ post = async () => message, current = () => true } = {}) {
  const writes = []; const session = { accountId: 'a', version: 1 }; let invalidations = 0;
  const detail = { data: inquiry, refetch() {} };
  const messages = { data: { pages: [page()] }, dataUpdatedAt: 1, refetch() {}, fetchNextPage() {} };
  const h = uiHarness({
    '@tanstack/react-query': { useQueryClient: () => ({}), useQuery: () => detail, useInfiniteQuery: () => messages },
    '@/features/buyer/messaging-queries': { conversationQuery: () => ({}), messagesQuery: () => ({}),
      refreshBuyerUnread() { invalidations++; }, postBuyerMessage: async (_client, _session, _id, input) => { writes.push(input); return post(input); } },
    '@/features/buyer/session': { isCurrentBuyerSession: current },
  });
  const { BuyerConversation } = h.load('src/components/buyer/BuyerConversation.tsx');
  return { ...h, writes, detail, messages, render: () => h.state.render(BuyerConversation, { session, id }), invalidations: () => invalidations };
}

test('conversation distinguishes senderType, orders messages and never adds delivery indicators', () => {
  const h = conversationUI();
  h.messages.data.pages = [page([message, { ...message, id: olderId, senderType: 'agent', createdAt: '2026-11-18T05:00:00.000Z' }])];
  const list = nodes(h.render(), (n) => n.type === 'FlatList')[0];
  assert.equal(list.props.inverted, true);
  assert.deepEqual(list.props.data.map((m) => m.id), [messageId, olderId]);
  const buyer = list.props.renderItem({ item: message }); const agent = list.props.renderItem({ item: { ...message, senderType: 'agent' } });
  assert.equal(buyer.type(buyer.props).props.style[1].alignSelf, 'flex-end');
  assert.equal(agent.type(agent.props).props.style[1].alignSelf, 'flex-start');
  assert.doesNotMatch(JSON.stringify(buyer.type(buyer.props)), /Delivered|Read at|Online|Typing/);
  assert.equal(h.invalidations(), 1);
});

test('conversation loading, empty messages, errors, refresh and older-page retry remain accessible', () => {
  const h = conversationUI(); let refreshes = 0; let older = 0;
  h.detail.refetch = () => refreshes++;
  h.messages.refetch = () => refreshes++;
  h.messages.fetchNextPage = () => older++;
  h.detail.data = undefined;
  assert.equal(nodes(h.render(), (n) => n.type === 'QueryLoading')[0].props.label, 'Loading conversation…');
  h.detail.isError = true; h.detail.error = new AxiosError('', '', undefined, undefined, { status: 404 });
  const gone = nodes(h.render(), (n) => n.type === 'QueryError')[0];
  assert.match(gone.props.message, /unavailable/); gone.props.onRetry(); assert.equal(refreshes, 1);
  h.detail.isError = false; h.detail.data = inquiry; h.messages.data = undefined; h.messages.isPending = true;
  assert.equal(nodes(h.render(), (n) => n.type === 'QueryLoading')[0].props.label, 'Loading messages…');
  h.messages.isPending = false; h.messages.isError = true;
  nodes(h.render(), (n) => n.type === 'QueryError')[0].props.onRetry(); assert.equal(refreshes, 3);
  h.messages.isError = false; h.messages.data = { pages: [page([])] };
  assert.equal(nodes(h.render(), (n) => n.type === 'QueryEmpty').length, 1);
  h.messages.hasNextPage = true;
  nodes(h.render(), (n) => n.props.label === 'Load older messages')[0].props.onPress(); assert.equal(older, 1);
  h.messages.isFetching = true;
  nodes(h.render(), (n) => n.props.label === 'Load older messages')[0].props.onPress(); assert.equal(older, 1);
  h.messages.isError = true;
  h.messages.error = new AxiosError('private stack', '', undefined, undefined, { status: 403 });
  assert.equal(nodes(h.render(), (n) => n.type === 'FlatList').length, 0);
  assert.match(nodes(h.render(), (n) => n.type === 'QueryError')[0].props.message, /unavailable/);
});

test('failed sends preserve the draft and reuse the key; rapid taps cannot duplicate the POST', async () => {
  const pending = deferred(); let fail = true;
  const h = conversationUI({ post: async () => { await pending.promise; if (fail) throw new Error('Internal stack'); return message; } });
  const composer = () => nodes(h.render(), (n) => n.type === 'TextInput')[0].props;
  const button = () => nodes(h.render(), (n) => n.props.label === 'Send message')[0].props;
  composer().onChangeText(' Hello ');
  const submit = button().onPress; submit(); submit();
  assert.equal(h.writes.length, 1); assert.equal(button().loading, true); assert.equal(composer().editable, false);
  pending.resolve(); await tick();
  assert.equal(composer().value, ' Hello ');
  assert.equal(nodes(h.render(), (n) => n.type === 'Notice')[0].props.children, 'Unable to complete this request. Please try again.');
  fail = false; button().onPress(); await tick();
  assert.equal(h.writes[0].idempotencyKey, h.writes[1].idempotencyKey);
  assert.equal(composer().value, ''); assert.equal(button().loading, false);
});

test('editing a failed draft gets a new key, and late old-session success does not clear it', async () => {
  let current = true; const pending = deferred(); let count = 0;
  const h = conversationUI({ current: () => current, post: async () => { if (++count === 1) throw new Error('failed'); await pending.promise; return message; } });
  const composer = () => nodes(h.render(), (n) => n.type === 'TextInput')[0].props;
  const send = () => nodes(h.render(), (n) => n.props.label === 'Send message')[0].props.onPress();
  composer().onChangeText('Hello'); send(); await tick();
  composer().onChangeText('Changed'); send();
  assert.notEqual(h.writes[0].idempotencyKey, h.writes[1].idempotencyKey);
  current = false; pending.resolve(); await tick(); assert.equal(composer().value, 'Changed');
});

test('navigation validates IDs and session markers without exposing an unguarded screen', () => {
  const h = uiHarness({ '@tanstack/react-query': {}, '@/features/buyer/messaging-queries': {} });
  const { BuyerConversationRoute } = h.load('src/components/buyer/BuyerConversation.tsx');
  const session = { accountId: 'a', version: 2 };
  for (const params of [{ id: 'bad' }, { id: [id] }, { id, buyerSession: '1' }, { id, buyerSession: ['2'] }]) {
    assert.equal(BuyerConversationRoute({ session, params }).type, 'DiscoveryScreen');
  }
  assert.equal(BuyerConversationRoute({ session, params: { id } }).props.id, id);
  const source = readFileSync(join(root, 'src/app/_layout.tsx'), 'utf8');
  assert.match(source, /Stack\.Protected guard=\{role === 'buyer'\}>\s*<Stack\.Screen name="buyer\/index"/);
});

test('focus and foreground control activity; blur, background and unmount cancel scoped reads', () => {
  const state = hooks(); const cancelled = []; let focus; let listener; let removed = false;
  const load = loader({ react: state.module,
    'react-native': { AppState: { currentState: 'active', addEventListener: (_event, fn) => { listener = fn; return { remove() { removed = true; } }; } } },
    'expo-router': { useFocusEffect: (fn) => { focus = fn; } },
    '@tanstack/react-query': { useQueryClient: () => ({ cancelQueries: (options) => { cancelled.push(options.queryKey); } }) },
    './messaging-queries': { messagingKey: (session) => ['private', 'buyer', session.accountId, session.version, 'messaging'] },
  });
  const { useMessagingActive } = load('src/features/buyer/use-messaging-active.ts');
  const session = { accountId: 'a', version: 1 };
  const render = () => state.render(() => useMessagingActive(session, 'conversation', id), {});
  assert.equal(render(), false);
  const blur = focus(); assert.equal(render(), true);
  listener('background'); assert.equal(render(), false);
  listener('active'); assert.equal(render(), true);
  blur(); assert.equal(render(), false);
  assert.ok(cancelled.length >= 2);
  assert.ok(cancelled.every((key) => key.join('/') === `private/buyer/a/1/messaging/conversation/${id}`));
  state.unmount(); assert.equal(removed, true);
});

test('inactive inbox pauses polling and refuses manual fetches until focus returns', () => {
  let active = false; let options; let requests = 0;
  const h = uiHarness({
    '@/features/buyer/use-messaging-active': { useMessagingActive: () => active },
    '@tanstack/react-query': { useQuery: (value) => { options = value; return { data: [], refetch() { requests++; } }; } },
  });
  const { BuyerInquiries } = h.load('src/components/buyer/BuyerInquiries.tsx');
  const render = () => h.state.render(BuyerInquiries, { session: { accountId: 'a', version: 1 } });
  nodes(render(), (n) => n.type === 'RefreshControl')[0].props.onRefresh();
  assert.equal(options.enabled, false); assert.equal(options.refetchInterval, false); assert.equal(requests, 0);
  active = true;
  nodes(render(), (n) => n.type === 'RefreshControl')[0].props.onRefresh();
  assert.equal(options.enabled, true); assert.equal(options.refetchInterval, 5000); assert.equal(requests, 1);
});

test('buyer dashboard and protected route expose both entry points, with session keys on navigation', () => {
  const opens = []; let params = {}; let session = { accountId: 'a', version: 1 };
  const h = uiHarness({
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'react-native': new Proxy({ ...native, StyleSheet: native.StyleSheet, useWindowDimensions: () => ({ width: 400, fontScale: 1 }) }, { get: (o, k) => o[k] ?? k }),
    'lucide-react-native': new Proxy({}, { get: (_o, key) => key }),
    'expo-router': { useRouter: () => ({}), useLocalSearchParams: () => params },
    '@tanstack/react-query': { useQuery: () => ({ data: {} }) },
    '@/features/buyer/queries': { buyerQueries: () => ({ overview: {}, profile: {} }) },
    '@/features/buyer/session': { currentBuyerSession: () => session },
    '@/features/auth/session-store': { useSession: (select) => select({ user: session ? { id: session.accountId } : undefined }) },
    '@/features/navigation/corrections': { openHomeMaintenance: () => undefined },
    '@/components/buyer/BuyerListings': {}, '@/components/buyer/BuyerProfileScreen': {},
    '@/components/buyer/BuyerSavedSearches': {}, '@/components/buyer/BuyerSavedSearchEditor': {},
    '@/components/buyer/BuyerInquiries': { BuyerInquiries: 'Inquiries' },
    '@/components/buyer/BuyerConversation': { BuyerConversationRoute: 'Conversation' },
    '../properties': {},
  });
  // Use loading queries for the dashboard; counts are covered by the Phase 3B suite.
  const dashboardLoader = loader({ ...ui, react: h.state.module,
    'react-native': new Proxy({ StyleSheet: native.StyleSheet, useWindowDimensions: () => ({ width: 400, fontScale: 1 }) }, { get: (o, k) => o[k] ?? k }),
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    'lucide-react-native': new Proxy({}, { get: (_o, key) => key }),
    '@tanstack/react-query': { useQuery: () => ({ refetch() {} }) },
    '@/features/buyer/queries': { buyerQueries: () => ({ overview: {}, profile: {} }) },
  });
  const { BuyerDashboard } = dashboardLoader('src/components/buyer/BuyerDashboard.tsx');
  const dashboard = BuyerDashboard({ session, name: 'Buyer', onOpen: (view) => opens.push(view) });
  for (const label of ['Inquiries', 'Inbox']) nodes(dashboard, (n) => n.props.label === label)[0].props.onPress();
  assert.deepEqual(opens, ['inquiries', 'inbox']);
  const home = h.load('src/app/buyer/index.tsx').default;
  params = { view: 'inbox' }; assert.equal(home().type, 'Inquiries'); assert.equal(home().props.inbox, true);
  params = { view: 'inquiries' }; assert.equal(home().props.inbox, false);
  params = { view: 'conversation', id, buyerSession: '1' }; assert.equal(home().type, 'Conversation');
  session = undefined; assert.equal(home(), null);
});
