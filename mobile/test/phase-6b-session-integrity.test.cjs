const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { join, dirname, resolve } = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { AxiosError, isCancel } = require('axios');

const root = join(__dirname, '..');
const compiled = new Map();
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function loader(overrides = {}) {
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} };
    modules.set(file, module);
    if (!compiled.has(file)) compiled.set(file, new Function('exports', 'require', 'module', ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText));
    compiled.get(file)(module.exports, name => {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (/\.(png|jpg)$/.test(name)) return name;
      if (!name.startsWith('.') && !name.startsWith('@/')) return require(name);
      const path = name.startsWith('@/') ? join(root, 'src', name.slice(2)) : resolve(dirname(file), name);
      return load(existsSync(`${path}.ts`) ? `${path}.ts` : `${path}.tsx`);
    }, module);
    return module.exports;
  }
  return file => load(join(root, file));
}
const profile = (id, role = 'buyer', name = id) => ({ _id: id, role, name, email: `${id}@example.invalid`, avatarUrl: 'https://example.invalid/avatar', agencyAddress: 'Office' });
function failure(config, status = 401) {
  return new AxiosError('Synthetic rejection', 'ERR_BAD_REQUEST', config, undefined, { config, status, statusText: 'Rejected', headers: {}, data: { message: 'Unauthorized' } });
}
// Only advance Promise jobs, never depend on elapsed time.
async function settle() { for (let i = 0; i < 20; i++) await Promise.resolve(); }
function harness() {
  const values = new Map(), calls = [], requests = [], logoutRequests = [];
  const native = {
    getItemAsync: async key => values.get(key) ?? null,
    setItemAsync: async (key, value) => { calls.push(['set', key]); values.set(key, value); },
    deleteItemAsync: async key => { calls.push(['delete', key]); values.delete(key); },
  };
  const load = loader({ 'expo-secure-store': native, '@/config/env': { API_BASE_URL: 'https://example.invalid/api/v1', API_ORIGIN: 'https://example.invalid' } });
  const { apiClient } = load('src/lib/api-client.ts');
  const auth = load('src/features/auth/session-store.ts');
  const state = () => auth.useSession.getState();
  let responseHandler = async () => { throw Error('Unexpected request'); };
  let logoutHandler = async () => ({});
  apiClient.defaults.adapter = async config => {
    const target = config.url === '/auth/logout' ? logoutRequests : requests;
    target.push(config);
    const data = await (config.url === '/auth/logout' ? logoutHandler : responseHandler)(config);
    return { config, data: { success: true, statusCode: 200, data }, status: 200, statusText: 'OK', headers: {} };
  };
  function respond(handler) {
    responseHandler = handler;
  }
  async function signIn(id, role = 'buyer', complete = true) {
    return state().signIn({ accessToken: `synthetic-${id}`, user: { id, role, name: id, email: `${id}@example.invalid`, profileComplete: complete } }, 'real-estate');
  }
  function assertAccount(id, role = 'buyer') {
    assert.equal(state().status, 'signedIn');
    assert.equal(state().user.id, id);
    assert.equal(state().user.role, role);
    assert.ok(values.get('auth_token') === `synthetic-${id}`);
    assert.equal(JSON.parse(values.get('auth_user')).id, id);
  }
  return {
    load, auth, state, values, native, calls, requests, logoutRequests, respond,
    setLogoutHandler(handler) { logoutHandler = handler; },
    signIn, assertAccount, apiClient,
  };
}

for (const role of ['buyer', 'agent', 'technician']) {
  test(`H1: delayed ${role} profile cannot replace B`, async () => {
    const h = harness(), started = deferred(), result = deferred();
    await h.signIn('A', role);
    h.respond(() => { started.resolve(); return result.promise; });
    const pending = h.state().refreshProfile();
    await started.promise;
    await h.state().signOut(); await h.signIn('B');
    result.resolve(profile('A', role));
    assert.equal(await pending, null); h.assertAccount('B');
  });
}
test('H1: logout while hydration is pending stays signed out', async () => {
  const h = harness(), started = deferred(), result = deferred();
  await h.signIn('A'); h.respond(() => { started.resolve(); return result.promise; });
  const pending = h.state().refreshProfile(); await started.promise;
  await h.state().signOut(); result.resolve(profile('A'));
  assert.equal(await pending, null); assert.equal(h.state().user, null); assert.equal(h.values.size, 0);
});
test('H1: successful server logout uses the captured token after local cleanup', async () => {
  const h = harness(); await h.signIn('A');
  await h.state().signOut(); await settle();
  assert.equal(h.state().status, 'signedOut'); assert.equal(h.state().user, null); assert.equal(h.values.size, 0);
  assert.equal(h.logoutRequests.length, 1);
  assert.equal(h.logoutRequests[0].headers.get('Authorization'), 'Bearer synthetic-A');
  assert.equal(h.logoutRequests[0].timeout, 3000);
});
for (const [label, status] of [['server error', 500], ['expired token', 401], ['revoked token', 403]]) {
  test(`H1: ${label} cannot prevent local logout`, async () => {
    const h = harness(); await h.signIn('A');
    h.setLogoutHandler(config => { throw failure(config, status); });
    await h.state().signOut(); await settle();
    assert.equal(h.state().status, 'signedOut'); assert.equal(h.state().user, null); assert.equal(h.values.size, 0);
    assert.equal(h.logoutRequests.length, 1);
  });
}
test('H1: network rejection cannot prevent local logout', async () => {
  const h = harness(); await h.signIn('A');
  h.setLogoutHandler(() => { throw Error('offline'); });
  await h.state().signOut(); await settle();
  assert.equal(h.state().status, 'signedOut'); assert.equal(h.state().user, null); assert.equal(h.values.size, 0);
});
test('H1: a never-settling server logout cannot delay local logout', async () => {
  const h = harness(), never = deferred(); await h.signIn('A');
  h.setLogoutHandler(() => never.promise);
  await h.state().signOut();
  assert.equal(h.state().status, 'signedOut'); assert.equal(h.state().user, null); assert.equal(h.values.size, 0);
  assert.equal(h.logoutRequests.length, 1);
});
test('H1: a late logout request cannot revoke the next account token', async () => {
  const h = harness(); await h.signIn('A');
  const signedOut = h.state().signOut();
  const signedIn = h.signIn('B');
  await signedOut; await signedIn; await settle();
  h.assertAccount('B');
  assert.equal(h.logoutRequests.length, 1);
  assert.equal(h.logoutRequests[0].headers.get('Authorization'), 'Bearer synthetic-A');
});
test('H1: obsolete invalid profile cannot sign out B', async () => {
  const h = harness(), started = deferred(), result = deferred();
  await h.signIn('A'); h.respond(() => { started.resolve(); return result.promise; });
  const pending = h.state().refreshProfile(); await started.promise; await h.signIn('B');
  result.resolve(profile('A', 'admin')); assert.equal(await pending, null); h.assertAccount('B');
});
test('H1: restoration response cannot overwrite a newer login', async () => {
  const h = harness(), started = deferred(), result = deferred();
  await h.signIn('A'); h.respond(() => { started.resolve(); return result.promise; });
  const pending = h.state().restore(); await started.promise; await h.signIn('B');
  result.resolve(profile('A')); await pending; h.assertAccount('B');
});
test('H1: restoration token read cannot overwrite a newer login', async () => {
  const h = harness(), started = deferred(), result = deferred();
  await h.signIn('A');
  h.native.getItemAsync = async key => { if (key === 'auth_token') { started.resolve(); return result.promise; } return h.values.get(key); };
  const pending = h.state().restore(); await started.promise; await h.signIn('B');
  result.resolve('synthetic-A'); await pending; h.assertAccount('B'); assert.equal(h.requests.length, 0);
});
test('H1: newest concurrent hydration wins, including profile completion', async () => {
  const h = harness(), first = deferred(), second = deferred(), one = deferred(), two = deferred();
  await h.signIn('A', 'agent', false); let n = 0;
  h.respond(() => { if (++n === 1) { one.resolve(); return first.promise; } two.resolve(); return second.promise; });
  const a = h.state().refreshProfile(); await one.promise; const b = h.state().refreshProfile(); await two.promise;
  second.resolve(profile('A', 'agent', 'new')); await b;
  first.resolve({ ...profile('A', 'agent'), avatarUrl: null }); assert.equal(await a, null);
  assert.equal(h.state().user.name, 'new'); assert.equal(h.state().user.profileComplete, true);
  assert.equal(JSON.parse(h.values.get('auth_user')).name, 'new');
});
test('H1: older hydration cannot write while a newer one is pending', async () => {
  const h = harness(), first = deferred(), second = deferred(), one = deferred(), two = deferred();
  await h.signIn('A'); let n = 0;
  h.respond(() => { if (++n === 1) { one.resolve(); return first.promise; } two.resolve(); return second.promise; });
  const a = h.state().refreshProfile(); await one.promise; const b = h.state().refreshProfile(); await two.promise;
  first.resolve(profile('A', 'buyer', 'old')); assert.equal(await a, null); assert.equal(h.state().user.name, 'A');
  second.resolve(profile('A', 'buyer', 'new')); await b; assert.equal(h.state().user.name, 'new');
});
test('H1: setter rejects missing context, mismatched identity and obsolete context', async () => {
  const h = harness(); await h.signIn('A');
  assert.equal(await h.state().setUser(h.state().user), false);
  const update = h.auth.beginProfileUpdate();
  assert.equal(await h.state().setUser({ ...h.state().user, id: 'other' }, update), false);
  const old = h.state().user; await h.signIn('B');
  assert.equal(await h.state().setUser(old, update), false); h.assertAccount('B');
});
test('H1: an in-flight native profile write finishes before B persists', async () => {
  const h = harness(), started = deferred(), finish = deferred(); await h.signIn('A');
  const save = h.native.setItemAsync;
  h.native.setItemAsync = async (key, value) => { if (key === 'auth_user' && JSON.parse(value).name === 'delayed') { started.resolve(); await finish.promise; } return save(key, value); };
  const old = h.state().setUser({ ...h.state().user, name: 'delayed' }, h.auth.beginProfileUpdate());
  await started.promise; const next = h.signIn('B'); finish.resolve();
  assert.equal(await old, false); await next; h.assertAccount('B');
});
test('H1: concurrent persistence cannot restore A or clear B', async () => {
  const h = harness(), started = deferred(), finish = deferred(); const save = h.native.setItemAsync;
  h.native.setItemAsync = async (key, value) => { if (key === 'auth_user' && JSON.parse(value).id === 'A') { started.resolve(); await finish.promise; } return save(key, value); };
  const old = h.signIn('A').catch(e => e); await started.promise; const next = h.signIn('B'); finish.resolve();
  assert.match((await old).message, /cancelled/); await next; h.assertAccount('B');
});
test('H1: logout during native persistence completes before the next login', async () => {
  const h = harness(), started = deferred(), finish = deferred(); const save = h.native.setItemAsync;
  h.native.setItemAsync = async (key, value) => { if (key === 'auth_user' && JSON.parse(value).id === 'A') { started.resolve(); await finish.promise; } return save(key, value); };
  const old = h.signIn('A').catch(e => e); await started.promise;
  const logout = h.state().signOut(); assert.equal(h.state().status, 'signedOut');
  const next = h.signIn('B'); finish.resolve(); await old; await logout; await next; h.assertAccount('B');
});
test('H1: failed obsolete persistence does not delete new credentials', async () => {
  const h = harness(), started = deferred(), finish = deferred(); const save = h.native.setItemAsync;
  h.native.setItemAsync = async (key, value) => { if (key === 'auth_user' && JSON.parse(value).id === 'A') { started.resolve(); await finish.promise; throw Error('synthetic'); } return save(key, value); };
  const old = h.signIn('A').catch(e => e); await started.promise; const next = h.signIn('B'); finish.resolve();
  await old; await next; h.assertAccount('B'); assert.equal(h.calls.filter(x => x[0] === 'delete').length, 0);
});
test('H2: token read across switching cancels before dispatch', async () => {
  const h = harness(), started = deferred(), finish = deferred(); await h.signIn('A');
  h.native.getItemAsync = async key => { if (key === 'auth_token') { started.resolve(); return finish.promise; } return h.values.get(key); };
  h.respond(() => { throw Error('must not dispatch'); });
  const pending = h.apiClient.post('/write', {}).catch(e => e); await started.promise; await h.signIn('B');
  finish.resolve('synthetic-A'); assert.ok(isCancel(await pending)); h.assertAccount('B'); assert.equal(h.requests.length, 0);
});
test('H2: explicitly bound profile cancels before token lookup', async () => {
  const h = harness(); await h.signIn('A');
  const pending = h.load('src/features/auth/api.ts').getProfile(h.auth.beginProfileUpdate().generation).catch(e => e);
  await h.signIn('B'); assert.ok(isCancel(await pending)); h.assertAccount('B'); assert.equal(h.requests.length, 0);
});
for (const path of ['/users/profile', '/buyer/overview']) {
  test(`H2: delayed ${path} 401 leaves B and storage intact`, async () => {
    const h = harness(), started = deferred(), finish = deferred(); await h.signIn('A');
    h.respond(async c => { started.resolve(); await finish.promise; throw failure(c); });
    const pending = h.apiClient.get(path).catch(e => e); await started.promise; await h.signIn('B');
    const deletes = h.calls.length; finish.resolve(); assert.equal((await pending).response.status, 401);
    await settle(); h.assertAccount('B'); assert.equal(h.calls.length, deletes); assert.equal(h.requests.length, 1);
  });
}
test('H2: current profile 401 clears credentials exactly once', async () => {
  const h = harness(); await h.signIn('A'); h.respond(c => { throw failure(c); });
  await assert.rejects(h.apiClient.get('/users/profile')); await settle();
  assert.equal(h.state().status, 'signedOut'); assert.equal(h.values.size, 0);
  assert.equal(h.calls.filter(x => x[0] === 'delete').length, 3);
});
test('H2: concurrent 401s verify once and never replay writes', async () => {
  const h = harness(), started = deferred(), finish = deferred(); await h.signIn('A'); let checks = 0;
  h.respond(async c => { if (c.url === '/users/profile') { checks++; started.resolve(); await finish.promise; } throw failure(c); });
  const pending = [h.apiClient.post('/one'), h.apiClient.post('/two')].map(p => p.catch(e => e));
  await started.promise; await Promise.all(pending); assert.equal(checks, 1); finish.resolve(); await settle();
  assert.equal(h.state().status, 'signedOut'); assert.equal(h.requests.length, 3);
  assert.equal(h.calls.filter(x => x[0] === 'delete').length, 3);
});
test('H2: old verification failure cannot invalidate B', async () => {
  const h = harness(), started = deferred(), finish = deferred(); await h.signIn('A');
  h.respond(async c => { if (c.url === '/users/profile') { started.resolve(); await finish.promise; } throw failure(c); });
  await h.apiClient.get('/endpoint').catch(() => {}); await started.promise; await h.signIn('B');
  finish.resolve(); await settle(); h.assertAccount('B');
});
test('H2: old verification finalizer cannot unlock the new verification', async () => {
  const h = harness(), one = deferred(), two = deferred(), first = deferred(), second = deferred();
  await h.signIn('A'); let checks = 0;
  h.respond(async c => { if (c.url === '/users/profile') { if (++checks === 1) { one.resolve(); return first.promise; } two.resolve(); return second.promise; } throw failure(c); });
  await h.apiClient.get('/one').catch(() => {}); await one.promise; await h.signIn('B');
  await h.apiClient.get('/two').catch(() => {}); await two.promise;
  first.resolve(profile('A')); await settle(); await h.apiClient.get('/three').catch(() => {}); assert.equal(checks, 2);
  second.resolve(profile('B')); await settle(); h.assertAccount('B');
});
test('H2: endpoint 401 with valid profile preserves session and error', async () => {
  const h = harness(); await h.signIn('A');
  h.respond(c => { if (c.url === '/users/profile') return profile('A'); throw failure(c); });
  await assert.rejects(h.apiClient.get('/endpoint'), e => e.response.status === 401); await settle(); h.assertAccount('A');
});
test('H2: transient verification failure preserves session', async () => {
  const h = harness(); await h.signIn('A');
  h.respond(c => { throw failure(c, c.url === '/users/profile' ? 503 : 401); });
  await assert.rejects(h.apiClient.get('/endpoint')); await settle(); h.assertAccount('A');
});
test('H2: unauthenticated 401 propagates without verification', async () => {
  const h = harness(); h.respond(c => { assert.equal(c.headers.get('Authorization'), undefined); throw failure(c); });
  await assert.rejects(h.apiClient.get('/public')); assert.equal(h.requests.length, 1); assert.equal(h.calls.length, 0);
});
test('H2: auth 401 and forbidden responses preserve session', async () => {
  const h = harness(); await h.signIn('A'); h.respond(c => { throw failure(c, c.url === '/auth/login' ? 401 : 403); });
  await assert.rejects(h.apiClient.post('/auth/login')); await assert.rejects(h.apiClient.get('/forbidden')); h.assertAccount('A');
});
test('H2: caller cancellation is preserved', async () => {
  const h = harness(); await h.signIn('A'); const controller = new AbortController(); controller.abort();
  await assert.rejects(h.apiClient.get('/cancel', { signal: controller.signal }), isCancel); h.assertAccount('A');
});

test('H2: a new login of the same account has a new generation', async () => {
  const h = harness(), started = deferred(), finish = deferred(); await h.signIn('A');
  h.respond(async c => { started.resolve(); await finish.promise; throw failure(c); });
  const pending = h.apiClient.get('/users/profile').catch(e => e); await started.promise; await h.signIn('A');
  finish.resolve(); await pending; h.assertAccount('A');
});
test('H2: token read after logout is suppressed', async () => {
  const h = harness(), started = deferred(), finish = deferred(); await h.signIn('A');
  h.native.getItemAsync = async () => { started.resolve(); return finish.promise; };
  const pending = h.load('src/lib/secure-storage.ts').getToken(); await started.promise;
  await h.state().signOut(); finish.resolve('synthetic-A'); assert.equal(await pending, null);
});

function completionHarness(h) {
  const slots = []; let cursor = 0, effects = [];
  const changed = (a, b) => !a || a.some((v, i) => v !== b[i]);
  const submissions = [];
  let imagePickerResult = { canceled: true, assets: [] };
  let completeHandler;
  const authApi = h.load('src/features/auth/api.ts');
  const screenApi = {
    ...authApi,
    completeAgentProfile(...args) {
      submissions.push(args);
      return completeHandler ? completeHandler(...args) : authApi.completeAgentProfile(...args);
    },
  };
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], v => { slots[i] = typeof v === 'function' ? v(slots[i]) : v; }]; },
    useCallback(fn, deps) { const i = cursor++; if (!slots[i] || changed(slots[i].deps, deps)) slots[i] = { fn, deps }; return slots[i].fn; },
    useEffect(fn, deps) { const i = cursor++; if (changed(slots[i], deps)) { slots[i] = deps; effects.push(fn); } },
  };
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
  const useSession = fn => fn(h.state());
  useSession.getState = h.state;
  const load = loader({ react, 'react/jsx-runtime': jsx, 'react-native': new Proxy({ StyleSheet: { create: x => x } }, { get: (o, k) => o[k] ?? k }),
    'expo-image-picker': { launchImageLibraryAsync: async () => imagePickerResult }, 'lucide-react-native': {}, '@/components/ui/Button': { Button: 'Button' }, '@/components/ui/Field': { Field: 'Field' },
    '@/components/ui/Notice': { Notice: 'Notice' }, '@/components/ui/AuthScreen': { KeyboardScreen: 'KeyboardScreen' }, '@/theme/tokens': { colors: {}, fonts: {}, tw: {} },
    '@/features/auth/session-store': { ...h.auth, useSession }, '@/features/auth/api': screenApi, '@/lib/api-client': h.load('src/lib/api-client.ts'),
  });
  const Screen = load('src/app/agent/profile-completion.tsx').default;
  return {
    submissions,
    setImagePickerResult(result) { imagePickerResult = result; },
    setCompleteHandler(handler) { completeHandler = handler; },
    render() { cursor = 0; effects = []; const tree = Screen(); effects.forEach(fn => fn()); return tree; },
  };
}
function nodes(tree, type) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(x => nodes(x, type));
  return [...(tree.type === type ? [tree] : []), ...Object.values(tree.props ?? {}).flatMap(x => nodes(x, type))];
}
test('H1: completion screen ignores a late GET', async () => {
  const h = harness(), started = deferred(), finish = deferred(); await h.signIn('A', 'agent', false);
  h.respond(() => { started.resolve(); return finish.promise; }); const ui = completionHarness(h); ui.render();
  await started.promise; await h.signIn('B'); finish.resolve(profile('A', 'agent')); await settle(); h.assertAccount('B');
});
test('H1: completion screen accepts a current GET', async () => {
  const h = harness(); await h.signIn('A', 'agent', false); h.respond(() => profile('A', 'agent'));
  completionHarness(h).render(); await settle();
  h.assertAccount('A', 'agent'); assert.equal(h.state().user.profileComplete, true);
});
test('H1: completion screen displays the current incomplete agent profile', async () => {
  const h = harness(); await h.signIn('A', 'agent', false); h.respond(() => agentProfile('A', 'Office', null));
  const ui = completionHarness(h); ui.render(); await settle(); const form = ui.render();
  h.assertAccount('A', 'agent'); assert.equal(h.state().user.profileComplete, false);
  assert.equal(nodes(form, 'Field')[0].props.value, 'Office');
});
for (const switched of [false, true]) {
  test(`H1: completion PATCH ${switched ? 'ignores old session' : 'continues current flow'}`, async () => {
    const h = harness(), started = deferred(), finish = deferred(); await h.signIn('A', 'agent', false);
    h.respond(c => { if (c.url === '/users/profile') return { ...profile('A', 'agent'), agencyAddress: '' }; started.resolve(); return finish.promise; });
    const ui = completionHarness(h); ui.render(); await settle();
    nodes(ui.render(), 'Field')[0].props.onChangeText('Office');
    const pending = nodes(ui.render(), 'Button').find(x => x.props.label === 'Save and continue').props.onPress();
    await started.promise; if (switched) await h.signIn('B'); finish.resolve(profile('A', 'agent')); await pending;
    h.assertAccount(switched ? 'B' : 'A', switched ? 'buyer' : 'agent'); assert.equal(h.state().user.profileComplete, true);
  });
}

function agentProfile(id, agencyAddress, avatarUrl) {
  return { ...profile(id, 'agent'), agencyAddress, avatarUrl };
}
function profilePreview(tree) {
  return nodes(tree, 'Image').find(node => node.props.accessibilityLabel === 'Profile picture preview');
}
function profileSubmit(tree) {
  return nodes(tree, 'Button').find(node => node.props.label === 'Save and continue');
}

test('H1: mounted completion form switches agents, clears A file, and submits only B data', async () => {
  const h = harness();
  await h.signIn('A', 'agent', false);
  h.respond(c => c.headers.get('Authorization') === 'Bearer synthetic-A'
    ? agentProfile('A', 'Agent A private office', null)
    : agentProfile('B', 'Agent B private office', null));
  const ui = completionHarness(h);
  ui.render(); await settle();
  let form = ui.render();
  assert.equal(nodes(form, 'Field')[0].props.value, 'Agent A private office');
  h.assertAccount('A', 'agent');

  ui.setImagePickerResult({ canceled: false, assets: [{ uri: 'file://agent-a-private-avatar.png', mimeType: 'image/png', fileName: 'agent-a.png' }] });
  await nodes(form, 'Pressable')[0].props.onPress();
  form = ui.render();
  assert.equal(profilePreview(form).props.source.uri, 'file://agent-a-private-avatar.png');

  // Keep the same completionHarness instance across the account change.
  await h.signIn('B', 'agent', false);
  ui.render(); await settle();
  form = ui.render();
  assert.equal(nodes(form, 'Field')[0].props.value, 'Agent B private office');
  assert.equal(profilePreview(form), undefined);
  assert.doesNotMatch(JSON.stringify(form), /Agent A private office|agent-a-private-avatar/);

  ui.setImagePickerResult({ canceled: false, assets: [{ uri: 'file://agent-b-avatar.png', mimeType: 'image/png', fileName: 'agent-b.png' }] });
  await nodes(form, 'Pressable')[0].props.onPress();
  form = ui.render();
  assert.equal(profilePreview(form).props.source.uri, 'file://agent-b-avatar.png');
  ui.setCompleteHandler(async (address, file) => agentProfile('B', address, file?.uri ?? 'https://example.invalid/b-avatar'));
  await profileSubmit(form).props.onPress();

  assert.equal(ui.submissions.length, 1);
  assert.equal(ui.submissions[0][0], 'Agent B private office');
  assert.equal(ui.submissions[0][1].uri, 'file://agent-b-avatar.png');
  assert.equal(ui.submissions[0][1].uri.includes('agent-a-private-avatar'), false);
  h.assertAccount('B', 'agent');
  assert.equal(h.state().user.profileComplete, true);
});

test('H1: late A GET cannot replace B data in the same mounted completion screen', async () => {
  const h = harness(), aStarted = deferred(), aResult = deferred();
  await h.signIn('A', 'agent', false);
  h.respond(c => {
    if (c.headers.get('Authorization') === 'Bearer synthetic-A') { aStarted.resolve(); return aResult.promise; }
    return agentProfile('B', 'Agent B current office', null);
  });
  const ui = completionHarness(h);
  ui.render(); await aStarted.promise;
  await h.signIn('B', 'agent', false);
  ui.render(); await settle();
  let form = ui.render();
  assert.equal(nodes(form, 'Field')[0]?.props.value, 'Agent B current office', JSON.stringify({ requests: h.requests.length, form }));
  aResult.resolve(agentProfile('A', 'Agent A late office', 'https://example.invalid/a-avatar'));
  await settle(); form = ui.render();
  assert.equal(nodes(form, 'Field')[0].props.value, 'Agent B current office');
  assert.equal(profilePreview(form), undefined);
  h.assertAccount('B', 'agent');
  assert.equal(h.state().user.agencyAddress, undefined);
});

test('H1: late A PATCH cannot change B form or leave B submitting', async () => {
  const h = harness(), patchStarted = deferred(), patchResult = deferred();
  await h.signIn('A', 'agent', false);
  h.respond(c => c.headers.get('Authorization') === 'Bearer synthetic-A'
    ? agentProfile('A', 'Agent A office', null)
    : agentProfile('B', 'Agent B office', null));
  const ui = completionHarness(h);
  ui.setCompleteHandler((address, file) => { patchStarted.resolve({ address, file }); return patchResult.promise; });
  ui.render(); await settle();
  let form = ui.render();
  ui.setImagePickerResult({ canceled: false, assets: [{ uri: 'file://agent-a-patch-avatar.png', mimeType: 'image/png', fileName: 'agent-a.png' }] });
  await nodes(form, 'Pressable')[0].props.onPress();
  form = ui.render();
  const pending = profileSubmit(form).props.onPress();
  await patchStarted.promise;

  await h.signIn('B', 'agent', false);
  ui.render(); await settle();
  form = ui.render();
  assert.equal(nodes(form, 'Field')[0].props.value, 'Agent B office');
  assert.equal(profilePreview(form), undefined);
  assert.equal(profileSubmit(form).props.disabled, false);
  assert.equal(profileSubmit(form).props.label, 'Save and continue');
  patchResult.resolve(agentProfile('A', 'Agent A late saved office', 'https://example.invalid/a-saved-avatar'));
  await pending; form = ui.render();
  assert.equal(nodes(form, 'Field')[0].props.value, 'Agent B office');
  assert.equal(profilePreview(form), undefined);
  h.assertAccount('B', 'agent');
  assert.equal(h.state().user.profileComplete, false);
  assert.equal(h.state().user.agencyAddress, undefined);
});

test('H1: same-account re-login reloads the form for its new generation', async () => {
  const h = harness(), oldStarted = deferred(), oldResult = deferred(); let reads = 0;
  await h.signIn('A', 'agent', false);
  const oldGeneration = h.state().sessionGeneration;
  h.respond(() => {
    if (++reads === 1) { oldStarted.resolve(); return oldResult.promise; }
    return agentProfile('A', 'Agent A new-generation office', null);
  });
  const ui = completionHarness(h);
  ui.render(); await oldStarted.promise;
  await h.signIn('A', 'agent', false);
  assert.notEqual(h.state().sessionGeneration, oldGeneration);
  ui.render(); await settle();
  let form = ui.render();
  assert.equal(nodes(form, 'Field')[0].props.value, 'Agent A new-generation office');
  oldResult.resolve(agentProfile('A', 'Agent A stale-generation office', 'https://example.invalid/stale-avatar'));
  await settle(); form = ui.render();
  assert.equal(nodes(form, 'Field')[0].props.value, 'Agent A new-generation office');
  assert.equal(profilePreview(form), undefined);
  h.assertAccount('A', 'agent');
  assert.equal(h.state().user.profileComplete, false);
});
