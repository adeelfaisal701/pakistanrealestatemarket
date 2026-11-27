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

const propertyId = '507f1f77bcf86cd799439011';
const otherPropertyId = '507f1f77bcf86cd799439012';
const conversationId = '507f191e810c19729de860ea';
const messageId = '507f191e810c19729de860eb';
const token = 'ab'.repeat(32);
const expiresAt = '2100-01-01T00:00:00.000Z';
const validation = loadTypeScript('src/features/property-conversations/validation.ts');
const identifiers = loadTypeScript('src/features/analytics/identifiers.ts');

test('public visitor transport is interceptor-free and cannot attach account bearer auth', () => {
  const client = read('src/features/public-interactions/client.ts');
  assert.match(client, /axios\.create\(/);
  assert.match(client, /baseURL: API_BASE_URL/);
  assert.doesNotMatch(client, /interceptors|getToken|Authorization|Bearer|apiClient/);
});

test('visitor API uses only public routes, X-Visitor-Session, and contract-shaped bodies', async () => {
  const requests = [];
  const publicInteractionClient = {
    post: async (path, body, config) => {
      requests.push({ method: 'POST', path, body, config });
      if (path === '/messages/visitor-session') {
        return { data: { data: { visitorSessionToken: token, expiresAt } } };
      }
      if (path.endsWith('/conversation')) {
        return { data: { data: conversationResponse() } };
      }
      return { data: { data: messageResponse() } };
    },
    get: async (path, config) => {
      requests.push({ method: 'GET', path, config });
      if (path.startsWith('/properties/')) {
        return { data: { data: { availabilityStatus: 'available' } } };
      }
      if (path.endsWith('/messages')) {
        return { data: { data: { messages: [messageResponse()], hasMore: false, nextBefore: null } } };
      }
      return { data: { data: conversationResponse() } };
    },
  };
  const api = loadTypeScript('src/features/property-conversations/api.ts', {
    '@/features/public-interactions/client': { publicInteractionClient },
    '@/features/property-conversations/validation': validation,
  });

  assert.deepEqual(await api.createVisitorSession(propertyId), { visitorSessionToken: token, expiresAt });
  assert.equal(await api.fetchCurrentPropertyAvailability(propertyId), 'available');
  await api.startVisitorConversation(propertyId, token, {
    visitorName: 'Public Visitor',
    visitorEmail: 'visitor@example.com',
  });
  await api.fetchVisitorConversation(conversationId, token);
  await api.fetchVisitorMessages(conversationId, token, { limit: 30 });
  const key = '7e78e1d2-a94a-48c2-8cdb-baa35ec207af';
  await api.sendVisitorMessage(conversationId, token, { content: 'Is this available?', idempotencyKey: key });

  assert.deepEqual(requests[0], {
    method: 'POST',
    path: '/messages/visitor-session',
    body: { propertyId },
    config: undefined,
  });
  assert.deepEqual(requests[1], {
    method: 'GET',
    path: `/properties/${propertyId}`,
    config: undefined,
  });
  assert.deepEqual(requests[2], {
    method: 'POST',
    path: `/messages/properties/${propertyId}/conversation`,
    body: { visitorName: 'Public Visitor', visitorEmail: 'visitor@example.com' },
    config: { headers: { 'X-Visitor-Session': token } },
  });
  assert.deepEqual(requests[3], {
    method: 'GET',
    path: `/messages/visitor/conversations/${conversationId}`,
    config: { headers: { 'X-Visitor-Session': token } },
  });
  assert.deepEqual(requests[4].config, {
    headers: { 'X-Visitor-Session': token },
    params: { limit: 30 },
  });
  assert.deepEqual(requests[5].body, { content: 'Is this available?', idempotencyKey: key });
  for (const request of requests) {
    assert.doesNotMatch(request.path, /buyer|agent|token=|visitorSessionToken|Authorization/i);
    assert.deepEqual(Object.keys(request.config?.headers ?? {}), request.config ? ['X-Visitor-Session'] : []);
  }
});

test('response normalizers whitelist public conversation fields and reject malformed contracts', async () => {
  let conversationData = conversationResponse();
  const publicInteractionClient = {
    get: async () => ({ data: { data: conversationData } }),
  };
  const api = loadTypeScript('src/features/property-conversations/api.ts', {
    '@/features/public-interactions/client': { publicInteractionClient },
    '@/features/property-conversations/validation': validation,
  });
  const result = await api.fetchVisitorConversation(conversationId, token);
  assert.equal(result.advertisementId, undefined);
  assert.equal(result.leadId, undefined);
  assert.equal(result.visitorEmail, undefined);
  assert.equal(result.visitorPhone, undefined);
  assert.deepEqual(result.property.location, { area: 'DHA Phase 6', city: 'Lahore' });
  assert.equal(result.property.location.address, undefined);
  assert.equal(result.property.privateLocation, undefined);
  assert.equal(result.agent.phone, undefined);

  conversationData = { ...conversationData, status: 'unexpected' };
  await assert.rejects(api.fetchVisitorConversation(conversationId, token), /response is invalid/);
});

test('identity, message, token, object-id, expiry, and cursor validation mirror the backend', () => {
  assert.equal(validation.isConversationObjectId(propertyId), true);
  assert.equal(validation.isConversationObjectId('bad'), false);
  assert.equal(validation.isVisitorSessionToken(token), true);
  assert.equal(validation.isVisitorSessionToken('secret'), false);
  assert.equal(validation.isValidVisitorExpiry(expiresAt, Date.parse('2099-01-01')), true);
  assert.equal(validation.isValidVisitorExpiry('2020-01-01T00:00:00.000Z'), false);
  assert.equal(validation.isMessageCursor(`2026-11-17T09:30:00.000Z|${messageId}`), true);
  assert.equal(validation.isMessageCursor('2026-11-17'), false);

  assert.deepEqual(validation.validateVisitorIdentity({ visitorName: ' A ' }).errors, {
    visitorName: 'Enter a name between 2 and 100 characters.',
  });
  assert.deepEqual(validation.validateVisitorIdentity({
    visitorName: ' Public Visitor ',
    visitorEmail: ' visitor@example.com ',
    visitorPhone: ' +923001234567 ',
  }).value, {
    visitorName: 'Public Visitor',
    visitorEmail: 'visitor@example.com',
    visitorPhone: '+923001234567',
  });
  assert.match(validation.validateVisitorIdentity({ visitorName: 'Visitor', visitorEmail: 'bad' }).errors.visitorEmail, /valid email/);
  assert.match(validation.validateVisitorIdentity({ visitorName: 'Visitor', visitorPhone: '0300 1234567' }).errors.visitorPhone, /10 to 15 digits/);
  assert.equal(validation.validateVisitorMessage('   ').value, undefined);
  assert.equal(validation.validateVisitorMessage('x'.repeat(2001)).value, undefined);
  assert.equal(validation.validateVisitorMessage(' hello ').value, 'hello');
});

test('secure storage is property-scoped, validates expiry, and supports exact recovery scopes', async () => {
  const values = new Map();
  const deleted = [];
  const secureStore = {
    getItemAsync: async (key) => values.get(key) ?? null,
    setItemAsync: async (key, value) => values.set(key, value),
    deleteItemAsync: async (key) => { deleted.push(key); values.delete(key); },
  };
  const storage = loadTypeScript('src/features/property-conversations/storage.ts', {
    'expo-secure-store': secureStore,
    '@/features/property-conversations/validation': validation,
  });

  await storage.saveVisitorSession(propertyId, { visitorSessionToken: token, expiresAt });
  await storage.saveVisitorSession(otherPropertyId, { visitorSessionToken: 'cd'.repeat(32), expiresAt });
  await storage.saveVisitorConversationId(propertyId, conversationId);
  assert.deepEqual(await storage.getVisitorCredentials(propertyId), {
    propertyId,
    token,
    expiresAt,
    conversationId,
  });

  const tokenOnly = await storage.clearVisitorConversationId(propertyId);
  assert.deepEqual(tokenOnly, { propertyId, token, expiresAt });
  assert.equal((await storage.getVisitorCredentials(otherPropertyId)).propertyId, otherPropertyId);
  await storage.clearVisitorCredentials(propertyId);
  assert.equal(await storage.getVisitorCredentials(propertyId), null);
  assert.notEqual(await storage.getVisitorCredentials(otherPropertyId), null);
  assert.ok(deleted.every((key) => key.endsWith(propertyId)));

  values.set(`visitor_chat_v1.${propertyId}`, JSON.stringify({ propertyId, token, expiresAt: '2020-01-01T00:00:00.000Z' }));
  assert.equal(await storage.getVisitorCredentials(propertyId), null);
  assert.equal(values.has(`visitor_chat_v1.${propertyId}`), false);
});

test('secure-storage failures are visible without disclosing credentials', async () => {
  const storage = loadTypeScript('src/features/property-conversations/storage.ts', {
    'expo-secure-store': {
      getItemAsync: async () => { throw new Error(`secret ${token}`); },
      setItemAsync: async () => { throw new Error(`secret ${token}`); },
      deleteItemAsync: async () => { throw new Error(`secret ${token}`); },
    },
    '@/features/property-conversations/validation': validation,
  });
  await assert.rejects(storage.getVisitorCredentials(propertyId), (error) => {
    assert.equal(error.message, 'Unable to access secure visitor chat storage. Please try again.');
    assert.doesNotMatch(error.message, new RegExp(token));
    return true;
  });
});

test('availability permits only exact available starts while saved chats are loaded first', () => {
  assert.equal(validation.canStartVisitorConversation('available'), true);
  assert.equal(validation.canStartVisitorConversation(' AVAILABLE '), false);
  assert.equal(validation.canStartVisitorConversation('sold'), false);
  assert.equal(validation.canStartVisitorConversation('reserved'), false);
  assert.equal(validation.canStartVisitorConversation(undefined), false);

  const component = read('src/components/marketplace/PropertyVisitorConversation.tsx');
  const savedBranch = component.indexOf('if (saved?.conversationId)');
  const newBranch = component.indexOf('fetchCurrentPropertyAvailability(property.id)');
  assert.ok(savedBranch >= 0 && newBranch >= 0);
  assert.match(component, /loadSavedConversation\(saved, sequence\)/);
  assert.match(component, /if \(!canStartVisitorConversation\(currentAvailability\)\)/);
  assert.match(component, /Existing saved conversations remain available/);
  assert.match(component, /continue this existing conversation/);
});

test('Chat and Enquiry are separate labels backed by one workflow and one modal', () => {
  const screen = read('src/app/property/[id].tsx');
  const component = read('src/components/marketplace/PropertyVisitorConversation.tsx');
  assert.match(screen, /<PropertyVisitorConversation property=\{property\}>[\s\S]*\{\(openConversation\) => \(/);
  assert.match(screen, /\(\['Chat', 'Enquiry'\] as const\)\.map\(\(label\) => \(/);
  assert.match(screen, /<Pressable key=\{label\}[\s\S]*onPress=\{open\}[\s\S]*<Text style=\{styles\.chatText\}>\{label\}<\/Text>/);
  assert.match(screen, /<AgentPanel property=\{property\}>\{contactRow\(openConversation\)\}<\/AgentPanel>/);
  assert.match(screen, /styles\.stickyContact\}>\{contactRow\(openConversation\)\}/);
  assert.match(component, /\{children\(\(\) => void openConversation\(\)\)\}/);
  assert.equal((component.match(/<Modal /g) ?? []).length, 1);
});

test('polling is foreground-only, every three seconds, and rejects overlapping work', async () => {
  assert.equal(validation.shouldPollVisitorConversation({ open: true, foregrounded: true, hasConversation: true, hasCredentials: true }), true);
  assert.equal(validation.shouldPollVisitorConversation({ open: true, foregrounded: false, hasConversation: true, hasCredentials: true }), false);
  assert.equal(validation.shouldPollVisitorConversation({ open: false, foregrounded: true, hasConversation: true, hasCredentials: true }), false);

  const gate = new validation.ConversationPollGate();
  let release;
  let runs = 0;
  const first = gate.run(async () => {
    runs += 1;
    await new Promise((resolve) => { release = resolve; });
  });
  assert.equal(await gate.run(async () => { runs += 1; }), false);
  release();
  assert.equal(await first, true);
  assert.equal(runs, 1);

  const component = read('src/components/marketplace/PropertyVisitorConversation.tsx');
  assert.match(component, /const POLL_INTERVAL_MS = 3000/);
  assert.match(component, /AppState\.addEventListener\('change'/);
  assert.match(component, /setInterval\(\(\) => void refreshConversation\(\), POLL_INTERVAL_MS\)/);
  assert.match(component, /return \(\) => clearInterval\(timer\)/);
  assert.match(component, /return \(\) => subscription\.remove\(\)/);
  assert.match(component, /The app will try again automatically/);
});

test('message merging is chronological and duplicate-safe across polling and pagination', () => {
  const later = { ...messageResponse(), id: '507f191e810c19729de860ec', createdAt: '2026-11-17T10:00:00.000Z' };
  const earlier = { ...messageResponse(), createdAt: '2026-11-17T09:00:00.000Z' };
  const merged = validation.mergeVisitorMessages([later], [earlier, later]);
  assert.deepEqual(merged.map((message) => message.id), [messageId, later.id]);

  const api = read('src/features/property-conversations/api.ts');
  const component = read('src/components/marketplace/PropertyVisitorConversation.tsx');
  assert.match(api, /limit < 1 \|\| limit > 50/);
  assert.match(component, /limit: 30,\s*before: nextBefore/);
  assert.match(component, /!hasMore \|\| !nextBefore \|\| loadingOlder/);
  assert.match(component, /setNextBefore\(page\.nextBefore\)/);
  assert.match(component, /setHasMore\(page\.hasMore\)/);
});

test('failed sends retain content and reuse the same UUID only on explicit retry', () => {
  const component = read('src/components/marketplace/PropertyVisitorConversation.tsx');
  const firstKey = identifiers.createUuidV4();
  const secondKey = identifiers.createUuidV4();
  assert.equal(identifiers.isUuidV4(firstKey), true);
  assert.equal(identifiers.isUuidV4(secondKey), true);
  assert.notEqual(firstKey, secondKey);
  assert.match(component, /setFailedDraft\(\{ content: validation\.value, idempotencyKey \}\)/);
  assert.match(component, /submitMessage\(failedDraft\.content, failedDraft\.idempotencyKey\)/);
  assert.match(component, /submitMessage\(draft, createUuidV4\(\)\)/);
  assert.doesNotMatch(component, /setInterval\([^)]*submitMessage|setTimeout\([^)]*submitMessage/s);
});

test('400 and 429 messages remain visible while network errors use the standard safe message', () => {
  const helpers = loadTypeScript('src/lib/api-client.ts', {
    '@/config/env': { API_BASE_URL: 'https://api.example.test/api/v1', API_ORIGIN: 'https://api.example.test' },
    '@/lib/media-url': { normalizeLoopbackImageUrls: () => undefined, resolveMediaUrl: () => undefined },
    '@/lib/secure-storage': { getToken: async () => null },
  });
  const apiError = (status, message) => ({
    isAxiosError: true,
    message: `Request failed with status ${status}`,
    response: { status, data: { message } },
  });
  assert.equal(helpers.getApiErrorMessage(apiError(400, ['Name is invalid', 'Phone is invalid'])), 'Name is invalid, Phone is invalid');
  assert.equal(helpers.getApiErrorMessage(apiError(429, 'Please wait before sending more messages.')), 'Please wait before sending more messages.');
  assert.equal(helpers.getApiErrorMessage({ isAxiosError: true, message: 'Network Error' }), 'Unable to reach the server. Check your internet connection and try again.');

  const component = read('src/components/marketplace/PropertyVisitorConversation.tsx');
  assert.match(component, /status === 401/);
  assert.match(component, /status === 404/);
  assert.match(component, /setFailedDraft\(/);
  assert.match(component, /setError\(getApiErrorMessage\(requestError\)\)/);
});

test('401 and 404 recovery scopes, loading states, keyboard safety, and privacy are explicit', () => {
  const component = read('src/components/marketplace/PropertyVisitorConversation.tsx');
  const api = read('src/features/property-conversations/api.ts');
  const storage = read('src/features/property-conversations/storage.ts');
  const types = read('src/features/property-conversations/types.ts');
  const sources = [component, api, storage, types].join('\n');

  assert.match(component, /status === 401[\s\S]*clearVisitorCredentials\(property\.id\)/);
  assert.match(component, /if \(status === 401\)[\s\S]*clearVisitorCredentials\(property\.id\)[\s\S]*else[\s\S]*clearVisitorConversationId\(property\.id\)/);
  assert.match(component, /Opening your secure conversation/);
  assert.match(component, /No messages yet/);
  assert.match(component, /Messages could not be refreshed/);
  assert.match(component, /SafeAreaView/);
  assert.match(component, /KeyboardAvoidingView/);
  assert.match(component, /minHeight: 48/);
  assert.match(component, /never share passwords, financial credentials, identity documents, or one-time codes/i);
  assert.doesNotMatch(sources, /console\.(log|warn|error)|PropertyReport|report-property|buyer\/conversations|privateLocation|encryptedData|shareToken|latitude|longitude|location\.address/i);
  assert.doesNotMatch(api, /params:\s*\{[^}]*token|`[^`]*\$\{token\}|analytics/i);
});

test('other later Phase 2 flows remain out of scope', () => {
  const detail = read('src/app/property/[id].tsx');
  const chat = read('src/components/marketplace/PropertyVisitorConversation.tsx');
  assert.doesNotMatch(`${detail}\n${chat}`, /saved-properties/i);
});

test('all previously protected mobile files remain byte-for-byte unchanged', () => {
  const expected = {
    'src/config/env.ts': '90830B9CE5CF195FC681640F1357BEFB83ECBD564219E102E02925938CD0D4C6',
    'src/lib/secure-storage.ts': '95CA7FF2CF0A2609DBAC2F076AFF45F18275DB92DD1B5C3099AF2D862C18FF56',
    'src/features/auth/session-store.ts': 'C5290985E62A08730493BE8604B07A2CE1A053D08E88636A6EAFBFB3698ED7BB',
    'src/app/_layout.tsx': '1951511D405FF8846431F1939D07CAF1BE559A0E19DFE52B2A0A4D918F7FFF32',
    'src/app/properties.tsx': '1871C1BAD3CE22CDB98F8D177152956D3B8264AF09E363A3A7DCCAC5BD66AC28',
    'src/components/marketplace/RemoteImage.tsx': 'E49324681D615A3F1687853261FBF334764D6D18B236752C7F00B6A8B7156BD9',
    'app.config.ts': '8B9362F83F656AEC4A5554DC81B36B3B0FCA20070CDDD6A70ABF280C7667B9DD',
    'test/baseline-stabilization.test.cjs': 'DE1BE3B80A62815E405D29D988B756B8A7B7F23FF862F0903C85D65E164F6422',
    'test-api-policy.json': '6EB01409457D3BFACAD258209BC3652A24F58AA07E3ECE0458E0BFBF116A9969',
    'src/components/marketplace/PropertyGallery.tsx': '07F38EE8C4D486DC92F3968FC2E3148951E6A6CE229A65C27F0404B6144D4E58',
    'src/components/marketplace/PropertyFeatureSections.tsx': '9E4B2567848851E3DBAAEDED34D04B8F7059DB1A12F90595B01AE374603EE5EF',
    'src/features/property-details/presentation.ts': 'E32E01F9B02DBFA71AF28C84CB53E5D34C068945C387C49DBEB67F2BFB889250',
  };
  for (const [path, hash] of Object.entries(expected)) {
    const actual = createHash('sha256').update(readFileSync(join(root, path))).digest('hex').toUpperCase();
    assert.equal(actual, hash, path);
  }
});

function conversationResponse() {
  return {
    id: conversationId,
    propertyId,
    advertisementId: otherPropertyId,
    leadId: '507f191e810c19729de860ed',
    visitorName: 'Public Visitor',
    visitorEmail: 'private@example.com',
    visitorPhone: '+923001234567',
    status: 'active',
    latestMessagePreview: '',
    latestMessageSender: null,
    unreadForAgent: 0,
    unreadForVisitor: 0,
    createdAt: '2026-11-17T09:00:00.000Z',
    property: {
      id: propertyId,
      title: 'Public home',
      images: ['/image.jpg'],
      location: { area: 'DHA Phase 6', city: 'Lahore', address: 'private street', latitude: 31.5 },
      privateLocation: { encryptedData: 'secret' },
      price: 25000000,
      availability: 'available',
    },
    agent: { name: 'Public Agent', phone: '+923001234567', agencyName: 'Agency' },
  };
}

function messageResponse() {
  return {
    id: messageId,
    conversationId,
    senderType: 'visitor',
    content: 'Is this available?',
    createdAt: '2026-11-17T09:30:00.000Z',
    readAt: null,
    deliveryStatus: 'sent',
  };
}
