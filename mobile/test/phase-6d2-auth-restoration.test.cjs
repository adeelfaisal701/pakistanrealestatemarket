const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { dirname, extname, join, resolve } = require('node:path');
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
    const localRequire = request => {
      if (Object.hasOwn(overrides, request)) return overrides[request];
      if (!request.startsWith('.') && !request.startsWith('@/')) return require(request);
      return load(sourceFile(filename, request).slice(mobileRoot.length + 1));
    };
    compiled.get(filename)(module.exports, localRequire, module);
    return module.exports;
  }
  return load;
}

function harness(initial = { status: 'signedOut', sessionGeneration: 10, user: null }) {
  let state = { area: 'real-estate', notice: null, ...initial };
  let buyerSession;
  let careSession;
  let agentSession;
  const listeners = new Set();
  const signOutClearers = new Set();
  const useSession = selector => selector(state);
  useSession.getState = () => state;
  useSession.subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };
  const setState = patch => {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener(state));
  };
  const auth = {
    useSession,
    onSignOut(clear) { signOutClearers.add(clear); return () => signOutClearers.delete(clear); },
  };
  const load = loader({
    './session-store': auth,
    '@/features/auth/session-store': auth,
    '@/features/buyer/session': { currentBuyerSession: () => buyerSession },
    '@/features/property-care/session': { currentCareSession: () => careSession },
    '@/features/agent/session': { currentAgentSession: () => agentSession },
  });
  const pending = load('src/features/auth/pending-destination.ts');
  const protectedRoutes = load('src/features/auth/protected-destination.ts');

  function sessionsFor(role, accountId) {
    buyerSession = role === 'buyer' ? { accountId, version: 101 } : undefined;
    careSession = role === 'buyer' || role === 'technician' ? { accountId, role, version: 201 } : undefined;
    agentSession = role === 'agent' ? { accountId, version: 301 } : undefined;
  }
  function signIn(role, accountId = `${role}-a`, profileComplete = true) {
    const generation = state.sessionGeneration + 1;
    setState({ status: 'signedOut', user: null, sessionGeneration: generation });
    sessionsFor(role, accountId);
    setState({ status: 'signedIn', sessionGeneration: generation, user: { id: accountId, role, profileComplete } });
    return generation;
  }
  function restore(role, accountId = `${role}-restored`) {
    const generation = Math.max(1, state.sessionGeneration + 1);
    setState({ status: 'restoring', user: null, sessionGeneration: generation });
    sessionsFor(role, accountId);
    setState({ status: 'signedIn', sessionGeneration: generation, user: { id: accountId, role, profileComplete: true } });
    return generation;
  }
  function signOut() {
    signOutClearers.forEach(clear => clear());
    sessionsFor(undefined, undefined);
    setState({ status: 'signedOut', user: null, sessionGeneration: state.sessionGeneration + 1 });
  }
  return { pending, protectedRoutes, signIn, restore, signOut, setState, sessionsFor, state: () => state };
}

test('signed-out buyer destination is preserved and restored once with the current buyer marker', () => {
  const h = harness();
  assert.deepEqual(h.pending.preservePendingDestination(`${origin}/buyer/saved-properties`, 1_000), {
    kind: 'pending', requestId: 1, requiredRole: 'buyer', loginRoute: '/login',
  });
  h.signIn('buyer', 'buyer-a');
  const first = h.pending.beginPendingDestinationRestoration(2_000);
  assert.deepEqual(first.route, { pathname: '/buyer', params: { view: 'saved-properties', buyerSession: '101' } });
  assert.equal(h.pending.beginPendingDestinationRestoration(2_000).kind, 'none');
  assert.equal(h.pending.finishPendingDestinationRestoration(first.ticket, true), true);
  assert.equal(h.pending.hasPendingDestination(), false);
  assert.equal(h.pending.beginPendingDestinationRestoration(2_000).kind, 'none');
});

test('agent login restores only an authorized complete-agent destination with a new marker', () => {
  const h = harness();
  h.pending.preservePendingDestination(`${origin}/agent/listings/${id.toUpperCase()}/edit`, 1_000);
  h.signIn('agent', 'agent-a', true);
  const result = h.pending.beginPendingDestinationRestoration(1_100);
  assert.deepEqual(result.route, { pathname: '/agent', params: { view: 'edit', agentSession: '301', id } });
});

test('incomplete agents cannot restore business tools and continue through the existing profile guard', () => {
  const h = harness();
  h.pending.preservePendingDestination(`${origin}/agent/ads`, 1_000);
  h.signIn('agent', 'agent-a', false);
  assert.deepEqual(h.pending.beginPendingDestinationRestoration(1_100), { kind: 'discarded', reason: 'profile-incomplete' });
  assert.equal(h.pending.hasPendingDestination(), false);
});

test('technician login restores technician jobs but cannot restore buyer destinations', () => {
  const h = harness();
  assert.equal(h.pending.preservePendingDestination(`${origin}/technician/jobs/${id}`, 1_000).loginRoute, '/care-login');
  h.signIn('technician', 'tech-a');
  assert.deepEqual(h.pending.beginPendingDestinationRestoration(1_100).route, {
    pathname: '/technician', params: { view: 'detail', careSession: '201', id },
  });

  const wrong = harness();
  wrong.pending.preservePendingDestination(`${origin}/buyer/notifications`, 1_000);
  wrong.signIn('technician', 'tech-b');
  assert.deepEqual(wrong.pending.beginPendingDestinationRestoration(1_100), { kind: 'discarded', reason: 'wrong-role' });
});

test('customer Care restoration validates category and creates only the current Care marker', () => {
  const h = harness();
  assert.equal(h.pending.preservePendingDestination(`${origin}/care/new?category=electrical`, 1_000).loginRoute, '/care-login');
  h.signIn('buyer', 'buyer-a');
  assert.deepEqual(h.pending.beginPendingDestinationRestoration(1_100).route, {
    pathname: '/care', params: { view: 'new', careSession: '201', category: 'electrical' },
  });
  assert.deepEqual(h.protectedRoutes.normalizeInboundWebsiteUrl(`${origin}/care/new?category=invented`), { kind: 'rejected', reason: 'invalid-query' });
});

test('a destination received during session restoration resumes only that verified generation', () => {
  const h = harness({ status: 'restoring', sessionGeneration: 0, user: null });
  h.pending.preservePendingDestination(`${origin}/buyer/inquiries?conversation=${id}`, 1_000);
  h.restore('buyer', 'buyer-restored');
  assert.deepEqual(h.pending.beginPendingDestinationRestoration(1_100).route, {
    pathname: '/buyer', params: { view: 'conversation', buyerSession: '101', id },
  });
});

test('a restore with no token rebinds to exactly the next interactive login', () => {
  const h = harness({ status: 'restoring', sessionGeneration: 0, user: null });
  h.pending.preservePendingDestination(`${origin}/buyer/profile`, 1_000);
  h.setState({ status: 'restoring', sessionGeneration: 1 });
  h.setState({ status: 'signedOut', sessionGeneration: 1 });
  h.signIn('buyer', 'buyer-a');
  assert.equal(h.pending.beginPendingDestinationRestoration(1_100).kind, 'navigate');
});

test('invalid and expired destinations are discarded without navigation', () => {
  const h = harness();
  assert.deepEqual(h.pending.preservePendingDestination(`${origin}/buyer/requirements/not-an-id`, 1_000), { kind: 'rejected', reason: 'invalid-identifier' });
  assert.equal(h.pending.hasPendingDestination(), false);
  h.pending.preservePendingDestination(`${origin}/buyer/requirements/${id}`, 1_000);
  h.signIn('buyer');
  assert.deepEqual(h.pending.beginPendingDestinationRestoration(1_000 + h.pending.PENDING_DESTINATION_TTL_MS + 1), { kind: 'discarded', reason: 'expired' });
});

test('external session markers and duplicate or array-shaped parameters never enter pending state', () => {
  for (const url of [
    `${origin}/buyer?buyerSession=999`,
    `${origin}/care/new?category=electrical&careSession=999`,
    `${origin}/agent?agentSession=999`,
    `${origin}/buyer/inquiries?conversation=${id}&conversation=${id}`,
    `${origin}/care/new?category%5B%5D=electrical`,
  ]) {
    const h = harness();
    assert.equal(h.pending.preservePendingDestination(url, 1_000).kind, 'rejected', url);
    assert.equal(h.pending.hasPendingDestination(), false, url);
  }
});

test('account switching and late authentication generations cannot restore an older intent', () => {
  const h = harness();
  h.pending.preservePendingDestination(`${origin}/buyer/requirements/${id}`, 1_000);
  h.signIn('buyer', 'buyer-a');
  // A second sign-in starts before the entry route can consume A's intent.
  h.signIn('buyer', 'buyer-b');
  assert.equal(h.pending.hasPendingDestination(), false);
  assert.equal(h.pending.beginPendingDestinationRestoration(1_100).kind, 'none');

  const late = harness();
  late.pending.preservePendingDestination(`${origin}/buyer/profile`, 1_000);
  late.setState({ status: 'signedOut', sessionGeneration: 11 });
  late.sessionsFor('buyer', 'buyer-b');
  late.setState({ status: 'signedIn', sessionGeneration: 12, user: { id: 'buyer-b', role: 'buyer', profileComplete: true } });
  assert.equal(late.pending.hasPendingDestination(), false);
});

test('explicit logout clears pending state before another account can use it', () => {
  const h = harness();
  h.pending.preservePendingDestination(`${origin}/buyer/saved-searches`, 1_000);
  h.signOut();
  assert.equal(h.pending.hasPendingDestination(), false);
  h.signIn('buyer', 'buyer-b');
  assert.equal(h.pending.beginPendingDestinationRestoration(1_100).kind, 'none');
});

test('public and browser-only URLs retain Phase 6D-1 behavior', () => {
  const h = harness();
  assert.equal(h.protectedRoutes.normalizeInboundWebsiteUrl(`${origin}/property/house-${id}`).kind, 'native');
  assert.deepEqual(h.protectedRoutes.normalizeInboundWebsiteUrl(`${origin}/shared-location#token=opaque`), {
    kind: 'browser', reason: 'browser-only', browserUrl: `${origin}/shared-location#token=opaque`,
  });
  assert.equal(h.protectedRoutes.normalizeInboundWebsiteUrl(`${origin}/admin`).kind, 'browser');
  assert.equal(h.protectedRoutes.normalizeInboundWebsiteUrl(`${origin}/agent/calls`).kind, 'browser');
});

test('route resolution revalidates account sessions and runtime descriptor values', () => {
  const h = harness();
  const context = {
    user: { id: 'buyer-a', role: 'buyer', profileComplete: true },
    buyerSession: { accountId: 'buyer-b', version: 4 },
  };
  assert.deepEqual(h.protectedRoutes.resolveProtectedDestination({ area: 'buyer', view: 'profile' }, context), {
    kind: 'discarded', reason: 'session-unavailable',
  });
  assert.deepEqual(h.protectedRoutes.resolveProtectedDestination({ area: 'buyer', view: 'requirement', id: '../admin' }, {
    ...context, buyerSession: { accountId: 'buyer-a', version: 4 },
  }), { kind: 'discarded', reason: 'invalid-destination' });
  assert.deepEqual(h.protectedRoutes.resolveProtectedDestination({ area: 'buyer', view: 'invented' }, {
    ...context, buyerSession: { accountId: 'buyer-a', version: 4 },
  }), { kind: 'discarded', reason: 'invalid-destination' });
});

test('the existing entry route owns restoration while login and SecureStore remain unchanged', () => {
  const entry = readFileSync(join(mobileRoot, 'src/app/index.tsx'), 'utf8');
  const restorer = readFileSync(join(mobileRoot, 'src/components/auth/PendingDestinationRestorer.tsx'), 'utf8');
  const pending = readFileSync(join(mobileRoot, 'src/features/auth/pending-destination.ts'), 'utf8');
  assert.match(entry, /PendingDestinationRestorer fallback=\{home\}/);
  assert.match(restorer, /router\.replace\(restoration\.route\)/);
  assert.doesNotMatch(pending, /SecureStore|saveSession|buyerSession.*input|agentSession.*input|careSession.*input/);
});
