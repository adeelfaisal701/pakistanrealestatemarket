const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');
const { createHash } = require('node:crypto');
const test = require('node:test');
const ts = require('typescript');
const { QueryClient } = require('@tanstack/react-query');
const root = join(__dirname, '..');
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
const id = '507f1f77bcf86cd799439011', other = '507f1f77bcf86cd799439012';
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
function uiHarness(overrides = {}) {
  const state = hooks();
  const load = loader({ 'react/jsx-runtime': jsx, react: state.module, 'react-native': native,
    'lucide-react-native': new Proxy({}, { get: (_value, key) => key }),
    '@/components/ui/Button': { Button: 'Button' }, '@/components/ui/Field': { Field: 'Field' }, '@/components/ui/SelectField': { SelectField: 'SelectField' },
    '@/lib/api-client': { getApiErrorMessage: e => e?.message ?? 'Failure' },
    '@/features/agent/session': { agentKey: () => ['private', 'agent', 'a', 1], isCurrentAgentSession: () => true },
    '@/features/agent/api': { agentApi: {} },
    '@/features/auth/session-store': { useSession: { setState() {} } },
    '@/components/marketplace/RemoteImage': { RemoteImage: 'RemoteImage' },
    '@/components/agent/Media': { pickImages: async () => [] },
    'expo-image-picker': {}, 'expo-router': { useRouter: () => ({}) }, 'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    './Listings': { AgentListings: 'Listings', AgentEditor: 'Editor' }, './Messaging': { AgentLeads: 'Leads', AgentInbox: 'Inbox', AgentConversation: 'Conversation' }, './Tools': {},
    './AgentNotifications': { AgentNotifications: 'AgentNotifications' },
    '@tanstack/react-query': { useQueryClient: () => ({}) }, ...overrides });
  function expand(tree) { if (Array.isArray(tree)) return tree.map(expand); if (!tree?.props) return tree; if (typeof tree.type === 'function') return expand(tree.type(tree.props)); return { ...tree, props: { ...tree.props, children: expand(tree.props.children) } }; }
  return { state, load, expand, render: (fn, props) => expand(state.render(fn, props)) };
}
test('query UI distinguishes loading, empty, failure, retry and confirmed cached content', () => {
  const h = uiHarness(), { Result } = h.load('src/components/agent/shared.tsx'); let refreshes = 0;
  const query = { data: undefined, refetch: () => refreshes++ };
  const render = () => h.render(Result, { query, children: value => `confirmed ${value}` });
  assert.match(JSON.stringify(render()), /Loading/); query.isError = true; query.error = Error('network unavailable');
  let tree = render(); nodes(tree, n => n.props.label === 'Retry')[0].props.onPress(); assert.equal(refreshes, 1); assert.match(JSON.stringify(tree), /network unavailable/);
  query.data = 17; assert.match(JSON.stringify(render()), /confirmed 17/); query.data = []; query.isError = false; assert.match(JSON.stringify(render()), /Nothing here/);
});
test('authorization failures suppress previously cached private content', () => { const h = uiHarness(), { Result } = h.load('src/components/agent/shared.tsx'); const tree = h.render(Result, { query: { data: 'private data', isError: true, error: { message: 'Forbidden', response: { status: 403 } }, refetch() {} }, children: v => v }); assert.doesNotMatch(JSON.stringify(tree), /private data/); });
test('dashboard sections independently render errors and authoritative CRM/analytics values', () => {
  const queries = { profile: { data: { name: 'Agent' } }, listings: { data: [] }, stats: { data: { totalLeads: 93 } }, analytics: { isError: true, error: Error('Analytics unavailable'), refetch() {} }, activity: { data: [] }, crmActivity: { data: [] } };
  const h = uiHarness({ '@/features/agent/hooks': { useAgentRead: (_s, key) => queries[key[0]] }, '@/features/agent/api': { agentApi: {} } });
  const { Dashboard } = h.load('src/components/agent/AgentWorkspace.tsx'); const tree = h.render(Dashboard, { session: {}, active: true, open() {} }); const serialized = JSON.stringify(tree);
  assert.match(serialized, /Analytics unavailable/); assert.match(serialized, /93/); assert.match(serialized, /Agent/); assert.match(serialized, /Nothing here/);
});
test('live listing counts exclude hidden, removed, archived and unavailable inventory', () => {
  const { listingCounts } = harness().load('src/features/agent/presentation.ts'); const live = { ...input, status: 'published', inventoryStatus: 'available', advertisementStatus: 'published' };
  assert.deepEqual(listingCounts([live, { ...live, adminHidden: true }, { ...live, adminRemoved: true }, { ...live, agentArchived: true }, { ...live, inventoryStatus: 'sold' }]), { total: 5, inventory: 4, live: 1, pending: 0, archived: 1 });
});
test('message-page merging deduplicates overlap, preserves timestamp/ID order and newest receipts', () => {
  const { orderedAgentMessages } = harness().load('src/features/agent/presentation.ts'); const a = { id, createdAt: '2026-11-19T00:00:00.000Z', content: 'A', readAt: null }, b = { ...a, id: other, content: 'B' };
  const result = orderedAgentMessages([{ messages: [b, { ...a, readAt: 'confirmed' }] }, { messages: [a] }]); assert.deepEqual(result.map(x => x.id), [id, other]); assert.equal(result[0].readAt, 'confirmed');
});
test('server validation rejection permits corrected listing creation without weakening ambiguous-failure protection', async () => { let fail = true; const h = harness(() => { if (fail) throw { response: { status: 400 } }; return { _id: id }; }), form = h.load('src/features/agent/listing-form.ts'), progress = { photos: [], removed: [] }, signal = new AbortController().signal; await assert.rejects(form.saveListing(input, progress, signal)); assert.equal(progress.uncertain, false); fail = false; assert.equal(await form.saveListing(input, progress, signal), id); });
function harness(handler = () => ({}), rawEnvelope = false) {
  let state = { status: 'signedOut', user: null }; const listeners = [];
  const sessionStore = { getState: () => state, subscribe: fn => listeners.push(fn) };
  const calls = [];
  const apiClient = { request: async config => { calls.push(config); const value = await handler(config); return { data: rawEnvelope ? value : { data: value } }; }, get: async (url, config) => apiClient.request({ ...config, url, method: 'get' }) };
  const load = loader({ '@/features/auth/session-store': { useSession: sessionStore }, '@/lib/api-client': { apiClient, unwrap: p => p.then(r => r.data.data), getApiErrorMessage: e => e?.message ?? 'Request failed.' } });
  const session = load('src/features/agent/session.ts'), api = load('src/features/agent/api.ts');
  const signIn = (accountId = 'agent-a', role = 'agent', profileComplete = true) => { state = { status: 'signedIn', user: { id: accountId, role, profileComplete } }; listeners.forEach(fn => fn(state)); return session.currentAgentSession(); };
  return { load, api, calls, signIn, ...session };
}
const input = { title: 'House', description: 'Family home', purpose: 'Sale', propertyType: 'House', price: 1e7, areaSize: 5, areaUnit: 'Marla', location: { city: 'Lahore', area: 'DHA' }, submissionMode: 'advertise' };
function profileHarness({ fail = false, current = true } = {}) {
  const profile = { _id: id, role: 'agent', name: 'Agent', email: 'agent@example.test', agencyAddress: 'Office', avatarUrl: 'https://example.test/avatar.jpg' };
  const writes = [], identity = [], errors = []; let task;
  const h = uiHarness({ './Media': { pickImages: async () => [] }, '@/components/marketplace/RemoteImage': { RemoteImage: 'RemoteImage' },
    '@/features/auth/session-store': { useSession: { setState: value => identity.push(value) } },
    '@/features/agent/session': { isCurrentAgentSession: () => current },
    '@/features/agent/api': { agentApi: { profile: async () => profile }, multipart: async (...args) => { writes.push(args); if (fail) throw Error('Server rejected update'); } },
    '@/features/agent/hooks': { useAgentRead: (_session, key) => key[0] === 'verification' ? { data: { eligible: true, status: 'not_submitted' } } : { data: profile }, useAgentAction: () => ({ busy: false, error: '', notice: '', setError: text => errors.push(text), run: (_key, request, done) => { task = request(new AbortController().signal).then(done).catch(e => errors.push(e.message)); return task; } }) } });
  const { AgentProfile } = h.load('src/components/agent/Tools.tsx');
  const render = () => h.render(AgentProfile, { session: { accountId: id, version: 1 }, active: true });
  return { ...h, render, writes, identity, errors, task: () => task };
}
test('profile save sends only office/avatar fields and refreshes identity after confirmation', async () => {
  const h = profileHarness(); const tree = h.render(); nodes(tree, n => n.type === 'Field' && n.props.label === 'Office address')[0].props.onChangeText('New office');
  nodes(h.render(), n => n.props.label === 'Save profile')[0].props.onPress(); await h.task();
  assert.deepEqual(h.writes[0].slice(0, 3), ['patch', '/users/agent/profile', { agencyAddress: 'New office' }]); assert.equal(h.identity.length, 1); assert.equal(h.identity[0].user.id, id);
});
test('failed profile update preserves identity and exposes the server error', async () => { const h = profileHarness({ fail: true }); nodes(h.render(), n => n.props.label === 'Save profile')[0].props.onPress(); await h.task(); assert.equal(h.identity.length, 0); assert.match(h.errors[0], /rejected/); });
test('blank office address stops profile submission before transport', () => { const h = profileHarness(); nodes(h.render(), n => n.type === 'Field' && n.props.label === 'Office address')[0].props.onChangeText(' '); nodes(h.render(), n => n.props.label === 'Save profile')[0].props.onPress(); assert.equal(h.writes.length, 0); assert.match(h.errors[0], /required/); });
test('late profile confirmation cannot replace a different agent session', async () => { const h = profileHarness({ current: false }); nodes(h.render(), n => n.props.label === 'Save profile')[0].props.onPress(); await h.task(); assert.equal(h.identity.length, 0); });
test('only the approved protected entry changed; all previous sources and tests retain their hashes', () => {
  const baseline = require('./fixtures/phase-4-protected.json');
  for (const item of baseline) { if (item.path === 'src/app/agent/index.tsx') continue; assert.equal(createHash('sha256').update(readFileSync(join(root, item.path))).digest('hex').toUpperCase(), item.hash, item.path); }
  assert.equal(readFileSync(join(root, 'src/app/agent/index.tsx'), 'utf8').replaceAll('\r', ''), "import { AgentWorkspace } from '@/components/agent/AgentWorkspace';\n\nexport default function AgentHome() {\n  return <AgentWorkspace />;\n}\n");
});
test('buyer, technician, admin and incomplete-agent sessions cannot issue agent requests', async () => {
  const h = harness(); for (const role of ['buyer', 'technician', 'admin']) assert.equal(h.signIn('x', role), undefined); assert.equal(h.signIn('x', 'agent', false), undefined);
  await assert.rejects(h.agentRequest({ accountId: 'x', version: 1 }, async () => 'bad'), /ended/);
});
test('account switch aborts old reads and rejects late responses even if transport ignores cancellation', async () => {
  const h = harness(), a = h.signIn(); let finish, signal; const pending = h.agentRequest(a, s => { signal = s; return new Promise(r => { finish = r; }); });
  const b = h.signIn('agent-b'); assert.equal(signal.aborted, true); finish('private A'); await assert.rejects(pending, /ended/); assert.notDeepEqual(h.agentKey(a), h.agentKey(b));
});
test('returning to the same account receives a different session version', () => { const h = harness(), a = h.signIn(); h.signIn('b'); const again = h.signIn(); assert.notEqual(a.version, again.version); });
test('query abort is combined with account cancellation', async () => { const h = harness(), a = h.signIn(), controller = new AbortController(); let finish, seen; const pending = h.agentRequest(a, s => { seen = s; return new Promise(r => { finish = r; }); }, controller.signal); controller.abort(); assert.ok(seen.aborted); finish(1); await assert.rejects(pending); });
test('mutation lock rejects repeated taps but permits a retry after failure', async () => { const h = harness(), a = h.signIn(); let finish; const pending = h.agentMutation(a, 'send', () => new Promise(r => { finish = r; })); await assert.rejects(h.agentMutation(a, 'send', async () => 1), /progress/); finish(2); assert.equal(await pending, 2); assert.equal(await h.agentMutation(a, 'send', async () => 3), 3); });
test('dashboard uses independent endpoints and authoritative statistics', async () => { const h = harness(c => { if (c.url === '/crm/stats') throw Error('unavailable'); return c.url.includes('analytics') ? { totals: { peopleReached: 9 }, daily: [{ peopleReached: 8 }, { peopleReached: 8 }] } : []; }); const signal = new AbortController().signal; const results = await Promise.allSettled([h.api.agentApi.stats(signal), h.api.agentApi.analytics(7, signal), h.api.agentApi.listings(signal)]); assert.equal(results[0].status, 'rejected'); assert.equal(results[1].value.totals.peopleReached, 9); assert.deepEqual(results[2].value, []); });
test('listings have no speculative server pagination and manager reads validate IDs', async () => { const h = harness(() => []), s = new AbortController().signal; await h.api.agentApi.listings(s); assert.equal(h.calls[0].url, '/properties/agent/my-listings'); assert.equal(h.calls[0].params, undefined); assert.throws(() => h.api.agentApi.listing('../admin', s), /Invalid/); });
test('publication creation preserves advertised mode and editing does not send images', async () => { const h = harness(() => ({ _id: id })), s = new AbortController().signal; const form = h.load('src/features/agent/listing-form.ts'); const progress = { photos: [], removed: [] }; await form.saveListing(input, progress, s); assert.equal(h.calls[0].data.submissionMode, 'advertise'); assert.equal(progress.id, id); await form.saveListing(input, progress, s); const update = h.calls.find(c => c.method === 'put' && c.url === `/properties/${id}`); assert.equal(update.data.submissionMode, undefined); assert.equal(update.data.images, undefined); });
test('archive, restore, inventory and ad actions use exact existing contracts', async () => { const h = harness(), s = new AbortController().signal; await h.api.agentApi.archive(id, false, s); await h.api.agentApi.archive(id, true, s); await h.api.agentApi.inventory(id, 'sold', s); await h.api.agentApi.adStatus(other, 'paused', s); assert.deepEqual(h.calls.map(c => [c.method, c.data]), [['delete', { confirmation: 'ARCHIVE PROPERTY' }], ['patch', { confirmation: 'RESTORE PROPERTY' }], ['patch', { status: 'sold' }], ['put', { status: 'paused' }]]); });
test('partial image failure retains created record and completed uploads for retry', async () => { let uploads = 0, fail = true; const h = harness(c => { if (c.url.endsWith('/images')) { uploads++; if (uploads === 2 && fail) throw Error('upload failed'); return { uploaded: [`https://example.test/${uploads}.jpg`] }; } return { _id: id }; }); const form = h.load('src/features/agent/listing-form.ts'), s = new AbortController().signal; const file = n => ({ uri: `file://${n}`, name: `${n}.jpg`, type: 'image/jpeg', size: 100 }); const progress = { photos: [file(1), file(2)], removed: [] }; await assert.rejects(form.saveListing(input, progress, s), /failed/); assert.equal(progress.id, id); assert.equal(typeof progress.photos[0], 'string'); fail = false; await form.saveListing(input, progress, s); assert.equal(h.calls.filter(c => c.method === 'post' && c.url === '/properties').length, 1); assert.equal(uploads, 3); assert.deepEqual(h.calls.at(-1).data.images, ['https://example.test/1.jpg', 'https://example.test/3.jpg']); });
test('ambiguous creation failure cannot automatically create a second record', async () => { const h = harness(() => { throw Error('timeout'); }), form = h.load('src/features/agent/listing-form.ts'), progress = { photos: [], removed: [] }, s = new AbortController().signal; await assert.rejects(form.saveListing(input, progress, s)); await assert.rejects(form.saveListing(input, progress, s), /Check My Listings/); assert.equal(h.calls.length, 1); });
test('invalid listing counts and bounds stop before transport', () => { const form = harness().load('src/features/agent/listing-form.ts'); for (const change of [{ price: 0 }, { areaSize: Infinity }, { features: { rooms: { kitchens: 51 } } }, { propertyType: 'Villa' }]) assert.throws(() => form.validateListing({ ...input, ...change })); });
test('relative image deletion is rejected without inventing a replacement URL', () => { const h = harness(); assert.throws(() => h.api.agentApi.removeImage(id, '/api/v1/properties/images/a.jpg', new AbortController().signal), /preserved/); assert.equal(h.calls.length, 0); });
test('feature options include every backend-approved amenity group', () => { const options = harness().load('src/features/agent/options.ts').featureOptions; assert.deepEqual(Object.values(options).map(keys => keys.length), [25, 15, 18, 12, 5]); });
test('agent inbox search and message cursor contracts remain agent-specific', async () => { const h = harness(), s = new AbortController().signal, cursor = `2026-11-19T00:00:00.000Z|${other}`; await h.api.agentApi.conversations(' home ', s); await h.api.agentApi.messages(id, cursor, s); await h.api.agentApi.unread(s); assert.equal(h.calls[0].params.q, 'home'); assert.deepEqual(h.calls[1].params, { limit: 30, before: cursor }); assert.ok(h.calls.every(c => c.url.startsWith('/messages/agent/'))); });
test('message retry preserves the supplied idempotency key and content', async () => { const h = harness(), s = new AbortController().signal, body = { content: 'Hello', idempotencyKey: '59c8f21c-1574-45f1-8f21-ad24478300e1' }; await h.api.agentApi.send(id, body, s); await h.api.agentApi.send(id, body, s); assert.deepEqual(h.calls[0].data, h.calls[1].data); });
test('CRM and offers send only supported status and association fields', async () => { const h = harness(), s = new AbortController().signal; await h.api.agentApi.leadStatus(id, 'contacted', '', s); await h.api.agentApi.offer(id, other, 'Please review', s); assert.deepEqual(h.calls[0].data, { status: 'contacted' }); assert.deepEqual(h.calls[1].data, { propertyId: other, message: 'Please review' }); });
test('agency list pagination reads sibling data and metadata from the real envelope', async () => {
  const h = harness(() => ({ success: true, statusCode: 200, data: [{ _id: id }], meta: { total: 7, page: 2, limit: 6, totalPages: 2 } }), true);
  const response = await h.api.agentApi.agencyListings('Agency', 2, new AbortController().signal);
  assert.deepEqual(response, { data: [{ _id: id }], total: 7, totalPages: 2 });
  assert.deepEqual(h.calls[0].params, { agencyName: 'Agency', page: 2, limit: 6, sortBy: 'newest' });
});
test('agency list pagination rejects missing or malformed backend metadata', async () => {
  const invalid = [
    null,
    { success: true, statusCode: 200, data: [], meta: undefined },
    { success: true, statusCode: 200, data: [], meta: { total: -1, page: 1, limit: 6, totalPages: 0 } },
    { success: true, statusCode: 200, data: [], meta: { total: 0, page: 0, limit: 6, totalPages: 0 } },
    { success: true, statusCode: 200, data: {}, meta: { total: 0, page: 1, limit: 6, totalPages: 0 } },
  ];
  for (const envelope of invalid) {
    const h = harness(() => envelope, true);
    await assert.rejects(h.api.agentApi.agencyListings('Agency', 1, new AbortController().signal), /response is invalid/);
  }
});
test('private location sharing uses recipient email and revokes through owned property route', async () => { const h = harness(), s = new AbortController().signal; await h.api.agentApi.createShare(id, 'buyer@example.test', s); await h.api.agentApi.revoke(id, other, s); assert.deepEqual(h.calls[0].data, { recipientEmail: 'buyer@example.test' }); assert.equal(h.calls[1].url, `/properties/${id}/location-shares/${other}`); });
test('requirement ranking preserves strong matches and does not remove other eligible inventory', () => { const { rankRequirementProperties } = harness().load('src/features/agent/requirement-ranking.ts'); const req = { ...input, id, purpose: 'buy', location: input.location }; const p = { ...input, id, title: 'Matching home' }, otherProperty = { ...p, id: other, propertyType: 'Plot', purpose: 'Rent', location: { city: 'Karachi', area: 'Clifton' } }; const ranked = rankRequirementProperties(req, [otherProperty, p]); assert.equal(ranked.matching[0].property.id, id); assert.equal(ranked.matching[0].strength, 'strong'); assert.equal(ranked.matching.length + ranked.other.length, 2); });

function agencyUiHarness(options = {}) {
  const agency = { name: 'Agency', description: '', agencyType: '', officeAddress: '', city: 'Lahore', phone: '', email: '', website: '', galleryUrls: [], agentCount: 1, agents: [] };
  const property = { ...input, _id: id };
  const pages = options.pages ?? {
    1: { data: { data: [property], total: 7, totalPages: 2 }, isFetching: false, refetch() {} },
    2: { data: { data: [{ ...property, _id: other, title: 'Second page' }], total: 7, totalPages: 2 }, isFetching: false, refetch() {} },
  };
  const agencyQuery = { data: agency, isFetching: false, refetch() {} };
  const pageReads = [], cacheWrites = [], identities = [], errors = [];
  let updateCalls = 0, profileCalls = 0, agencyReads = 0, profileFailures = options.profileFailures ?? 0, task;
  const saved = { ...agency, name: 'Saved Agency', galleryUrls: ['https://example.test/gallery.jpg'] };
  const profile = { _id: id, role: 'agent', name: 'Agent', email: 'agent@example.test', profileComplete: true };
  const agentApi = {
    updateAgency: async (_fields, files) => { updateCalls++; if (options.updateFails) { const error=Error('Upload rejected');error.response={status:400};throw error; } if(options.updateAmbiguous)throw Error('Response lost after upload');assert.ok(files.gallery?.length); return saved; },
    agency: async () => { agencyReads++; if(options.reconciliationFails)throw Error('Agency refresh unavailable');return options.reconciledAgency??saved; },
    profile: async () => { profileCalls++; if (profileFailures-- > 0) throw Error('Profile refresh unavailable'); return profile; },
  };
  const action = { busy: false, error: '', notice: '', setError: message => errors.push(message), run(_key, request, done) {
    task = Promise.resolve().then(() => request(new AbortController().signal)).then(value => { done?.(value); return value; }).catch(error => { action.error = error.message; errors.push(error.message); });
    return task;
  } };
  const confirmedNative = new Proxy({ StyleSheet: { create: value => value }, Alert: { alert: (_title, _message, buttons) => buttons.at(-1).onPress() } }, { get: (o, k) => o[k] ?? k });
  const client = { setQueryData: (key, value) => cacheWrites.push({ key, value }) };
  const h = uiHarness({
    'react-native': confirmedNative,
    '@/features/agent/api': { agentApi },
    '@/features/agent/hooks': { useAgentRead: (_session, key) => { if (key[0] === 'agency') return agencyQuery; if (key[0] === 'verification') return { data: { eligible: true, status: 'not_submitted' } }; if (key[0] === 'public-agency-verification') return {}; pageReads.push(key[2]); return pages[key[2]]; }, useAgentAction: () => action },
    '@/features/auth/roles': { sessionUserFromProfile: value => ({ id: value._id, role: 'agent', profileComplete: true }) },
    '@/features/auth/session-store': { useSession: { setState: value => identities.push(value) } },
    './Media': { pickImages: async () => [{ uri: 'file://gallery.jpg', name: 'gallery.jpg', type: 'image/jpeg', size: 100 }] },
    '@tanstack/react-query': { useQueryClient: () => client },
  });
  const { AgentAgency } = h.load('src/components/agent/Tools.tsx');
  const render = () => h.render(AgentAgency, { session: { accountId: id, version: 1 }, active: true, open() {} });
  return { ...h, action, agencyQuery, pages, pageReads, cacheWrites, identities, errors, render, task: () => task, counts: () => ({ updateCalls, profileCalls, agencyReads }) };
}

test('agency listing UI covers initial, next, end, empty and retry states', () => {
  const h = agencyUiHarness();
  let tree = h.render();
  assert.match(JSON.stringify(tree), /House/);
  let next = nodes(tree, node => node.props.label === 'Next page')[0];
  assert.equal(next.props.disabled, false);
  next.props.onPress();
  tree = h.render();
  assert.match(JSON.stringify(tree), /Second page/);
  assert.equal(nodes(tree, node => node.props.label === 'Next page')[0].props.disabled, true);
  assert.ok(h.pageReads.includes(2));

  h.agencyQuery.data = { ...h.agencyQuery.data, name: 'Renamed Agency' };
  h.render();
  tree = h.render();
  assert.equal(nodes(tree, node => node.type === 'Text' && Array.isArray(node.props.children) && node.props.children[0] === 'Page ' && node.props.children[1] === 1).length, 1);

  const empty = agencyUiHarness({ pages: { 1: { data: { data: [], total: 0, totalPages: 0 }, isFetching: false, refetch() {} } } });
  tree = empty.render();
  assert.match(JSON.stringify(tree), /No public listings/);
  assert.equal(nodes(tree, node => node.props.label === 'Next page')[0].props.disabled, true);

  let refreshes = 0;
  const failed = agencyUiHarness({ pages: { 1: { isError: true, error: Error('Page unavailable'), isFetching: false, refetch: () => refreshes++ } } });
  tree = failed.render();
  nodes(tree, node => node.props.label === 'Retry')[0].props.onPress();
  assert.equal(refreshes, 1);
  assert.match(JSON.stringify(tree), /Page unavailable/);
});

test('agent workspace pull refresh invalidates the current agency query scope', () => {
  const session = { accountId: id, version: 9 }, invalidations = [];
  const sessionStore = selector => selector({ user: { id, role: 'agent', profileComplete: true } });
  sessionStore.setState = () => {};
  const h = uiHarness({
    '@/features/auth/session-store': { useSession: sessionStore },
    '@/features/agent/session': { currentAgentSession: () => session, agentKey: value => ['private', 'agent', value.accountId, value.version], isCurrentAgentSession: () => true },
    '@/features/agent/hooks': { useAgentActive: () => true, useAgentRead: () => ({ data: { count: 0 } }) },
    '@/features/agent/api': { agentApi: {}, objectId: () => false },
    '@tanstack/react-query': { useIsFetching: () => 0, useQueryClient: () => ({ invalidateQueries: value => invalidations.push(value) }) },
    'expo-router': { useLocalSearchParams: () => ({ view: 'agency' }), useRouter: () => ({ push() {}, replace() {}, back() {}, canGoBack: () => false }) },
    './Tools': { AgentProfile: 'AgentProfile', AgentAgency: 'AgentAgency', AgentRequirements: 'AgentRequirements', AgentLocation: 'AgentLocation' },
    './AgentNotifications': { AgentNotifications: 'AgentNotifications' },
  });
  const tree = h.render(h.load('src/components/agent/AgentWorkspace.tsx').AgentWorkspace);
  nodes(tree, node => node.type === 'RefreshControl')[0].props.onRefresh();
  assert.deepEqual(invalidations, [{ queryKey: ['private', 'agent', id, 9] }]);
});

test('agency upload and profile refresh success clear accepted files and update identity', async () => {
  const h = agencyUiHarness();
  let tree = h.render();
  nodes(tree, node => node.props.label === 'Choose gallery images')[0].props.onPress();
  await Promise.resolve();
  tree = h.render();
  nodes(tree, node => node.props.label === 'Save shared agency profile')[0].props.onPress();
  await h.task();
  tree = h.render();
  assert.deepEqual(h.counts(), { updateCalls: 1, profileCalls: 1, agencyReads: 0 });
  assert.equal(h.cacheWrites.length, 1);
  assert.equal(h.identities.length, 1);
  assert.doesNotMatch(JSON.stringify(tree), /file:\/\/gallery.jpg|Retry account refresh/);
});

test('confirmed agency upload survives profile refresh failure and retries only the refresh', async () => {
  const h = agencyUiHarness({ profileFailures: 1 });
  let tree = h.render();
  nodes(tree, node => node.props.label === 'Choose gallery images')[0].props.onPress();
  await Promise.resolve();
  tree = h.render();
  assert.match(JSON.stringify(tree), /file:\/\/gallery.jpg/);
  nodes(tree, node => node.props.label === 'Save shared agency profile')[0].props.onPress();
  await h.task();
  tree = h.render();
  assert.deepEqual(h.counts(), { updateCalls: 1, profileCalls: 1, agencyReads: 0 });
  assert.match(JSON.stringify(tree), /changes were saved, but account refresh failed/);
  assert.doesNotMatch(JSON.stringify(tree), /file:\/\/gallery.jpg/);
  assert.equal(h.cacheWrites.length, 1);
  nodes(tree, node => node.props.label === 'Retry account refresh')[0].props.onPress();
  await h.task();
  tree = h.render();
  assert.deepEqual(h.counts(), { updateCalls: 1, profileCalls: 2, agencyReads: 0 });
  assert.doesNotMatch(JSON.stringify(tree), /Retry account refresh/);
  assert.equal(h.identities.length, 1);
});

test('agency upload failure keeps selected files and skips profile refresh', async () => {
  const h = agencyUiHarness({ updateFails: true });
  let tree = h.render();
  nodes(tree, node => node.props.label === 'Choose gallery images')[0].props.onPress();
  await Promise.resolve();
  tree = h.render();
  nodes(tree, node => node.props.label === 'Save shared agency profile')[0].props.onPress();
  await h.task();
  tree = h.render();
  assert.deepEqual(h.counts(), { updateCalls: 1, profileCalls: 0, agencyReads: 0 });
  assert.match(JSON.stringify(tree), /file:\/\/gallery.jpg/);
  assert.match(h.errors.join(' '), /Upload rejected/);
});

test('ambiguous agency upload is reconciled by GET but remains blocked when selected media cannot be verified', async () => {
  const h = agencyUiHarness({ updateAmbiguous: true });
  let tree = h.render();
  nodes(tree, node => node.props.label === 'Choose gallery images')[0].props.onPress();
  await Promise.resolve();
  tree = h.render();
  nodes(tree, node => node.props.label === 'Save shared agency profile')[0].props.onPress();
  await h.task();
  tree = h.render();
  assert.deepEqual(h.counts(), { updateCalls: 1, profileCalls: 0, agencyReads: 1 });
  assert.match(JSON.stringify(tree), /outcome is uncertain|blocked from retry/);
  assert.match(JSON.stringify(tree), /file:\/\/gallery.jpg/);
  assert.equal(nodes(tree, node => node.props.label === 'Save shared agency profile')[0].props.disabled, true);
  nodes(tree, node => node.props.label === 'Refresh agency profile for review')[0].props.onPress();
  await h.task();
  assert.deepEqual(h.counts(), { updateCalls: 1, profileCalls: 0, agencyReads: 2 });
  tree = h.render();
  nodes(tree, node => node.props.label === 'Discard blocked local attempt')[0].props.onPress();
  tree = h.render();
  assert.doesNotMatch(JSON.stringify(tree), /file:\/\/gallery.jpg|Discard blocked local attempt/);
  assert.deepEqual(h.counts(), { updateCalls: 1, profileCalls: 0, agencyReads: 2 });
});

test('agency reconciliation confirms only verifiable field or retained-gallery outcomes, never local upload bytes', async () => {
  const h=harness(),save=h.load('src/features/agent/agency-save.ts');
  const agency={name:'Agency',description:'Updated',agencyType:'',officeAddress:'',city:'Lahore',phone:'',email:'agent@example.test',website:'',galleryUrls:['https://example.test/kept.jpg'],agentCount:1,agents:[]};
  const fields={description:' Updated ',email:'AGENT@EXAMPLE.TEST',galleryUrls:JSON.stringify(agency.galleryUrls)};
  assert.equal(save.agencyUpdateMatches(fields,{},agency),true);
  assert.equal(save.agencyUpdateMatches(fields,{gallery:[{uri:'file://private.jpg',name:'private.jpg',type:'image/jpeg',size:100}]},agency),false);
  let patchCalls=0,reads=0,profiles=0;
  const result=await save.saveAgencyWithProfileRefresh(async()=>{patchCalls++;throw Error('response lost');},async()=>{profiles++;return {_id:id,role:'agent'};},{read:async()=>{reads++;return agency;},confirms:value=>save.agencyUpdateMatches(fields,{},value)});
  assert.equal(result.confirmation,'reconciled');assert.strictEqual(result.saved,agency);assert.deepEqual({patchCalls,reads,profiles},{patchCalls:1,reads:1,profiles:1});
});

test('failed agency reconciliation keeps an explicit uncertain outcome and never repeats PATCH', async () => {
  const save=harness().load('src/features/agent/agency-save.ts');let patchCalls=0,reads=0;
  await assert.rejects(save.saveAgencyWithProfileRefresh(async()=>{patchCalls++;throw Error('timeout');},async()=>{throw Error('profile must not run');},{read:async()=>{reads++;throw Error('read unavailable');},confirms:()=>false}),error=>error instanceof save.AgencySaveUncertainError&&/uncertain/.test(error.message));
  assert.deepEqual({patchCalls,reads},{patchCalls:1,reads:1});
});
