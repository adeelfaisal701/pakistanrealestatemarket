const test = require('node:test');
const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { dirname, extname, resolve } = require('node:path');
const ts = require('typescript');

const root = resolve(__dirname, '..');
const id = '507f1f77bcf86cd799439011';
const read = path => readFileSync(resolve(root, path), 'utf8');

function loader(overrides = {}) {
  const modules = new Map();
  function source(from, request) {
    const base = request.startsWith('@/') ? resolve(root, 'src', request.slice(2)) : resolve(dirname(from), request);
    if (extname(base)) return base;
    for (const extension of ['.ts', '.tsx']) if (existsSync(`${base}${extension}`)) return `${base}${extension}`;
    return base;
  }
  function load(relative) {
    const filename = resolve(root, relative);
    if (modules.has(filename)) return modules.get(filename).exports;
    const module = { exports: {} };
    modules.set(filename, module);
    const output = ts.transpileModule(readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const localRequire = request => {
      if (Object.hasOwn(overrides, request)) return overrides[request];
      if (!request.startsWith('.') && !request.startsWith('@/')) return require(request);
      return load(source(filename, request).slice(root.length + 1));
    };
    new Function('exports', 'require', 'module', output)(module.exports, localRequire, module);
    return module.exports;
  }
  return load;
}

test('directory profile screens pass the selected website URL and reset the view when it changes', () => {
  let params;
  const DirectoryProfile = () => null;
  const load = loader({
    'expo-router': { useLocalSearchParams: () => params },
    '@/components/marketplace/DirectoryProfile': { DirectoryProfile },
  });
  const agentScreen = load('src/app/agents/[id].tsx').default;
  const agencyScreen = load('src/app/agencies/profile.tsx').default;
  const origin = 'https://gharsafar.vercel.app';

  params = { id };
  assert.equal(agentScreen().props.uri, `${origin}/agents/${id}`);
  const firstKey = agentScreen().key;
  params = { id: '507f1f77bcf86cd799439012' };
  assert.notEqual(agentScreen().key, firstKey);
  params = { id: ['invalid'] };
  assert.equal(agentScreen().props.uri, undefined);

  params = { name: 'Raza Estates & The Advisors' };
  assert.equal(agencyScreen().props.uri, `${origin}/agencies/raza-estates-advisors`);
  params = { name: 'لاہور' };
  assert.equal(agencyScreen().props.uri, `${origin}/agencies?name=${encodeURIComponent(params.name)}`);
  params = { name: ' ' };
  assert.equal(agencyScreen().props.uri, undefined);
});

test('profile WebView keeps marketplace links internal and consumes Android back before the native stack', () => {
  const actions = [];
  let hardwareBack;
  const MarketplaceWebView = () => null;
  const origin = 'https://gharsafar.vercel.app';
  const load = loader({
    react: {
      useCallback: callback => callback,
      useMemo: callback => callback(),
      useRef: current => ({ current }),
      useState: value => [value, () => {}],
    },
    'expo-router': {
      useFocusEffect: callback => callback(),
      useNavigation: () => ({ isFocused: () => true }),
      useRouter: () => ({ canGoBack: () => true, back: () => actions.push('native back') }),
    },
    'react-native': {
      StyleSheet: { create: styles => styles },
      BackHandler: { addEventListener: (_, callback) => { hardwareBack = callback; return { remove() {} }; } },
      Linking: { openURL: async url => { actions.push(url); } },
      ActivityIndicator: 'spinner', Image: 'image', Text: 'text', View: 'view',
    },
    'react-native-safe-area-context': { SafeAreaView: 'safe-area' },
    '@/components/ui/Button': { Button: 'button' },
    '@/components/marketplace/MarketplaceWebView': { MarketplaceWebView, parseWebDestination: url => new URL(url) },
    '../../../assets/ghar-safar-logo.png': 'logo',
  });
  const { DirectoryProfile } = load('src/components/marketplace/DirectoryProfile.tsx');
  const screen = DirectoryProfile({ uri: `${origin}/agents/${id}`, kind: 'agent' });
  const web = screen.props.children[0].props;
  assert.equal(web.guardProfileFooter, true);
  web.ref.current = { goBack: () => actions.push('web back') };
  assert.equal(web.onShouldStartLoadWithRequest({ url: `${origin}/property/${id}` }), true);
  assert.equal(web.onShouldStartLoadWithRequest({ url: `${origin}/agencies/raza-estates` }), true);
  assert.equal(web.onShouldStartLoadWithRequest({ url: 'tel:+923001234567' }), false);
  web.onOpenWindow({ nativeEvent: { targetUrl: 'https://wa.me/923001234567' } });
  web.onNavigationStateChange({ canGoBack: true });
  assert.equal(hardwareBack(), true);
  web.onNavigationStateChange({ canGoBack: false });
  assert.equal(hardwareBack(), true);
  assert.deepEqual(actions, ['tel:+923001234567', 'https://wa.me/923001234567', 'web back', 'native back']);
  assert.equal(DirectoryProfile({ uri: `${origin}/agencies/raza-estates`, kind: 'agency' })
    .props.children[0].props.guardProfileFooter, true);
});

test('shared WebView restores profile footer hiding after style changes and history restoration', () => {
  const { MarketplaceWebView } = loader({
    'react-native-webview': { WebView: () => null },
  })('src/components/marketplace/MarketplaceWebView.tsx');
  const web = MarketplaceWebView({
    guardProfileFooter: true,
    injectedJavaScriptBeforeContentLoaded: 'window.before = true;',
    injectedJavaScript: 'window.after = true;',
  }).props;
  const { runInNewContext } = require('node:vm');
  const changes = [];
  const selector = 'footer.bg-ink-950, footer.bg-care-950';
  function footer(name, profile = true) {
    let display = '';
    let priority = '';
    return {
      nodeType: 1,
      matches: value => value === selector || (profile && value === 'footer.bg-ink-950'),
      querySelectorAll: () => [],
      style: {
        getPropertyValue: () => display,
        getPropertyPriority: () => priority,
        setProperty(key, value, importance) {
          changes.push([name, key, value, importance]);
          display = value;
          priority = importance;
        },
      },
      clearStyle() { display = ''; priority = ''; },
    };
  }
  const initial = footer('initial');
  const care = footer('care', false);
  const later = footer('later');
  const document = { querySelectorAll: value => {
    assert.equal(value, selector);
    return [initial, care];
  } };
  const observers = [];
  const watchedStyles = new Set();
  let pageShow;
  class MutationObserver {
    constructor(callback) { observers.push(callback); }
    observe(target, options) {
      if (target === document) assert.equal(options.childList && options.subtree, true);
      else {
        assert.equal(options.attributes, true);
        assert.equal(options.attributeFilter.join(), 'style');
        watchedStyles.add(target);
      }
    }
  }
  const context = { document, MutationObserver, window: { addEventListener(type, callback) {
    assert.equal(type, 'pageshow');
    pageShow = callback;
  } }, location: { origin: 'https://gharsafar.vercel.app' } };
  assert.equal(runInNewContext(web.injectedJavaScriptBeforeContentLoaded, context), true);
  assert.equal(runInNewContext(web.injectedJavaScript, context), true);
  assert.equal(context.window.before && context.window.after, true);
  assert.equal(observers.length, 1);
  observers[0]([{ addedNodes: [
    later,
    { nodeType: 1, matches: () => false, querySelectorAll: value => value === selector ? [footer('nested')] : [] },
    { ...footer('unrelated'), nodeType: 1, matches: () => false, querySelectorAll: () => [] },
    { nodeType: 3 },
  ] }]);
  assert.equal(watchedStyles.has(initial) && watchedStyles.has(later), true);
  assert.equal(watchedStyles.has(care), false);
  later.clearStyle();
  observers[0]([{ type: 'attributes', target: later }]);
  observers[0]([{ type: 'attributes', target: later }]);
  initial.clearStyle();
  pageShow();
  assert.deepEqual(changes, ['initial', 'care', 'later', 'nested', 'later', 'initial']
    .map(name => [name, 'display', 'none', 'important']));

  context.window = {};
  context.location.origin = 'https://example.test';
  runInNewContext(web.injectedJavaScript, context);
  assert.equal(observers.length, 1);
});

test('push taps accept opaque records and resolve only current-account destinations', () => {
  const load = loader({
    '@/features/agent/session': { currentAgentSession: () => ({ accountId: 'agent-a', version: 3 }) },
    '@/features/buyer/session': { currentBuyerSession: () => ({ accountId: 'buyer-a', version: 4 }) },
    '@/features/property-care/session': { currentCareSession: () => ({ accountId: 'tech-a', role: 'technician', version: 5 }) },
  });
  const { parsePushReference, pushDestination } = load('src/features/push/destinations.ts');
  assert.equal(parsePushReference({ feed: 'buyer', notificationId: '../admin', area: 'marketplace' }), undefined);
  assert.equal(parsePushReference({ feed: 'buyer', notificationId: id, area: 'care' }), undefined);
  const job = parsePushReference({ feed: 'user', notificationId: id, area: 'care', url: 'https://example.test' });
  assert.deepEqual(job, { feed: 'user', notificationId: id, area: 'care' });
  const tech = { id: 'tech-a', role: 'technician', profileComplete: true };
  assert.equal(pushDestination(job, { id, link: `/technician/jobs/${id}` }, tech)?.pathname, '/technician');
  assert.equal(pushDestination(job, { id, link: `/technician/jobs/${id}` }, { ...tech, id: 'other' }), undefined);
  assert.equal(pushDestination(job, { id, link: `/admin/maintenance/requests/${id}` }, tech), undefined);
  const buyer = { id: 'buyer-a', role: 'buyer', profileComplete: true };
  const project = parsePushReference({ feed: 'buyer', notificationId: id, area: 'marketplace' });
  assert.equal(pushDestination(project, { id, type: 'project_published', projectSlug: 'model-town' }, buyer), '/projects/model-town');
  assert.equal(pushDestination(project, { id, type: 'project_published', projectSlug: '../admin' }, buyer), undefined);
  const listing = parsePushReference({ feed: 'user', notificationId: id, area: 'marketplace' });
  const agent = { id: 'agent-a', role: 'agent', profileComplete: true };
  assert.deepEqual(pushDestination(listing, { id, link: '/agent/ads' }, agent), {
    pathname: '/agent', params: { view: 'ads', agentSession: '3' },
  });
  assert.equal(pushDestination(listing, { id, link: '/agent/ads' }, { ...agent, id: 'other' }), undefined);
  assert.deepEqual(pushDestination(listing, { id, link: '/agent/verification?kind=agency' }, agent), {
    pathname: '/agent', params: { view: 'agency-verification', agentSession: '3' },
  });
  assert.equal(pushDestination(listing, { id, link: '/agent/verification?kind=agency' }, { ...agent, id: 'other' }), undefined);
  assert.equal(pushDestination(listing, { id, link: '/agent/verification?kind=unknown' }, agent), undefined);
  assert.deepEqual(pushDestination(listing, { id, link: '/agent/promotion-credits?kind=agency' }, agent), {
    pathname: '/agent', params: { view: 'agency-promotion-credits', agentSession: '3' },
  });
  assert.equal(pushDestination(listing, { id, link: '/agent/promotion-credits?kind=agency' }, { ...agent, id: 'other' }), undefined);
});

function harness() {
  let state = { status: 'signedOut', user: null, area: 'real-estate' };
  let buyerSession;
  let agentSession;
  const preserved = [];
  const pushed = [];
  const useSession = selector => selector(state);
  useSession.getState = () => state;
  const load = loader({
    '@/features/auth/session-store': { useSession },
    '@/features/auth/pending-destination': {
      preservePendingDestination(url) {
        preserved.push(url);
        return { kind: 'pending', loginRoute: url.includes('/care') ? '/care-login' : '/login' };
      },
    },
    '@/features/buyer/session': { currentBuyerSession: () => buyerSession },
    '@/features/agent/session': { currentAgentSession: () => agentSession },
  });
  const navigation = load('src/features/navigation/corrections.ts');
  const propertyRoutes = load('src/features/navigation/property-routes.ts');
  const router = { push: href => pushed.push(href) };
  function signIn(role, profileComplete = true) {
    const user = { id: `${role}-a`, role, profileComplete };
    state = { status: 'signedIn', user, area: role === 'technician' ? 'property-care' : 'real-estate' };
    buyerSession = role === 'buyer' ? { accountId: user.id, version: 11 } : undefined;
    agentSession = role === 'agent' && profileComplete ? { accountId: user.id, version: 33 } : undefined;
  }
  return { navigation, propertyRoutes, router, pushed, preserved, signIn };
}

test('Home Maintenance opens the embedded public page for every account state', () => {
  const h = harness();
  h.navigation.openHomeMaintenance(h.router);
  assert.equal(h.navigation.PUBLIC_MAINTENANCE_URL, 'https://gharsafar.vercel.app/maintenance');
  for (const role of ['buyer', 'technician', 'agent']) {
    h.signIn(role);
    h.navigation.openHomeMaintenance(h.router);
  }
  assert.deepEqual(h.pushed, Array(4).fill('/maintenance'));
  assert.deepEqual(h.preserved, []);
});

test('pressing the visible Home Maintenance tab opens the WebView route on the first tap', () => {
  const h = harness();
  const jsx = (type, props) => ({ type, props });
  const load = loader({
    'react': { useState: initial => [typeof initial === 'function' ? initial() : initial] },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': {
      Image: 'Image', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
      Keyboard: { dismiss() {} }, StyleSheet: { create: styles => styles }, useWindowDimensions: () => ({ width: 390, fontScale: 1 }),
    },
    'expo-router': { useRouter: () => h.router },
    '@tanstack/react-query': {},
    'lucide-react-native': {},
    'react-native-svg': {},
    '@/components/ui/SelectField': {},
    '@/features/auth/session-store': {},
    '@/features/buyer/notifications-queries': {},
    '@/features/buyer/session': {},
    '@/features/buyer/use-notifications-active': {},
    '@/features/navigation/corrections': h.navigation,
    '../../../assets/marketplace/mobile-hero.png': 1,
    '../../../assets/ghar-safar-logo.png': 2,
  });
  const { HomeHero } = load('src/components/marketplace/HomeHero.tsx');
  function findMaintenanceTab(node) {
    const children = [node?.props?.children].flat();
    if (node?.props?.accessibilityRole === 'tab' && children.some(child => child?.props?.children === 'Maintenance')) return node;
    for (const child of children) {
      if (!child?.props) continue;
      const tab = findMaintenanceTab(child);
      if (tab) return tab;
    }
  }
  const hero = HomeHero({ city: 'Lahore', panel: 'property', onPanelChange: () => assert.fail('Maintenance must open a screen') });
  const tab = findMaintenanceTab(hero);
  assert.ok(tab, 'Home has a visible Maintenance tab');
  tab.props.onPress();
  assert.deepEqual(h.pushed, ['/maintenance']);
});

test('buyer notification bell uses the current marker and preserves the exact signed-out destination', () => {
  const h = harness();
  h.navigation.openBuyerNotifications(h.router);
  assert.deepEqual(h.preserved, ['https://gharsafar.vercel.app/buyer/notifications']);
  assert.equal(h.pushed.pop(), '/login');

  h.signIn('buyer');
  h.navigation.openBuyerNotifications(h.router);
  assert.deepEqual(h.pushed.pop(), { pathname: '/buyer', params: { view: 'notifications', buyerSession: '11' } });
});

test('notification access cannot cross from agent or technician roles', () => {
  const h = harness();
  h.signIn('agent');
  h.navigation.openBuyerNotifications(h.router);
  assert.equal(h.pushed.pop(), '/agent');
  h.signIn('technician');
  h.navigation.openBuyerNotifications(h.router);
  assert.equal(h.pushed.pop(), '/technician');
});

test('Post Property and Add Property preserve auth, role, and profile-completion restrictions', () => {
  const h = harness();
  h.navigation.openAgentPropertyCreate(h.router);
  assert.deepEqual(h.preserved, ['https://gharsafar.vercel.app/agent/add-property']);
  assert.equal(h.pushed.pop(), '/login');

  h.signIn('agent');
  h.navigation.openAgentPropertyCreate(h.router);
  assert.deepEqual(h.pushed.pop(), { pathname: '/agent', params: { view: 'create', agentSession: '33' } });
  h.signIn('agent', false);
  h.navigation.openAgentPropertyCreate(h.router);
  assert.equal(h.pushed.pop(), '/agent/profile-completion');
  h.signIn('buyer');
  h.navigation.openAgentPropertyCreate(h.router);
  assert.equal(h.pushed.pop(), '/agent-required');
  h.signIn('technician');
  h.navigation.openAgentPropertyCreate(h.router);
  assert.equal(h.pushed.pop(), '/agent-required');
});

test('all Home production actions use the centralized corrected navigation', () => {
  const hero = read('src/components/marketplace/HomeHero.tsx');
  const sections = read('src/components/marketplace/HomeSections.tsx');
  const footer = read('src/components/marketplace/SiteFooter.tsx');
  assert.match(hero, /openHomeMaintenance\(router\)/);
  assert.match(hero, /openBuyerNotifications\(router\)/);
  assert.match(hero, /openAgentPropertyCreate\(router\)/);
  assert.match(sections, /Add Property Free[\s\S]*openAgentPropertyCreate\(router\)|openAgentPropertyCreate\(router\)[\s\S]*Add Property Free/);
  assert.match(footer, /Post Free Listing[\s\S]*postFreeListing/);
  assert.doesNotMatch(`${hero}\n${sections}\n${footer}`, /laterHref\('(post-property|agent-add-property|notifications)'\)/);
});

test('signed-in agents and technicians receive useful Coming Later account navigation', () => {
  const screen = read('src/app/coming-later.tsx');
  assert.match(screen, /user\?\.role === 'agent' \|\| user\?\.role === 'technician'/);
  assert.match(screen, /currentAccountHref\(\)/);
  assert.match(screen, /Return to agent workspace/);
  assert.match(screen, /Return to technician workspace/);
  assert.match(screen, /Your \$\{user\.role\} account remains signed in/);
});

test('agency and requirement property records use validated production property routes', () => {
  const h = harness();
  assert.deepEqual(h.propertyRoutes.agentToolPropertyHref(id.toUpperCase(), 'Safe title'), {
    pathname: '/property/[id]', params: { id, title: 'Safe title' },
  });
  for (const invalid of [undefined, '', 'not-an-id', '../admin', `${id}/extra`, ['array']]) {
    assert.equal(h.propertyRoutes.agentToolPropertyHref(invalid, 'Unsafe'), undefined);
  }
  const tools = read('src/components/agent/Tools.tsx');
  assert.match(tools, /agentToolPropertyHref\(p\._id, p\.title\)/);
  assert.match(tools, /agentToolPropertyHref\(p\.id, p\.title\)/);
  assert.match(tools, /agentToolPropertyHref\(offer\.property\?\._id \?\? offer\.property\?\.id/);
  assert.match(tools, /href \? <Button label="Open property details"/);
  assert.match(tools, /href \? <Button label="Open offered property"/);
});

test('existing protected Expo Router guards remain unchanged and authoritative', () => {
  const layout = read('src/app/_layout.tsx');
  assert.match(layout, /guard=\{role === 'buyer'\}[\s\S]*buyer\/index[\s\S]*care\/index/);
  assert.match(layout, /guard=\{role === 'agent' && user\?\.profileComplete === true\}[\s\S]*agent\/index/);
  assert.match(layout, /guard=\{role === 'technician'\}[\s\S]*technician\/index/);
  assert.match(read('src/features/navigation/corrections.ts'), /preservePendingDestination/);
});

test('native listings accept only the server-confirmed promotion without altering images or agent data', () => {
  const { normalizePublicProperty } = loader()('src/types/marketplace.ts');
  const row = { _id: id, isFeatured: true, images: ['https://example.test/property.jpg'], agentId: { name: 'Test agent' } };
  for (const value of [undefined, null, 'invalid', 'normal']) {
    assert.equal(normalizePublicProperty({ ...row, activePromotionPackage: value }).activePromotionPackage, undefined);
  }
  for (const value of ['featured', 'prime', 'elite']) {
    const property = normalizePublicProperty({ ...row, activePromotionPackage: value });
    assert.equal(property.activePromotionPackage, value);
    assert.deepEqual(property.images, row.images);
    assert.deepEqual(property.agent, row.agentId);
  }
});

test('verification evidence uses only the authenticated revision endpoint and rejects non-image responses', async () => {
  const calls = [];
  const valid = { data: Uint8Array.from([255, 216, 255]).buffer, headers: { 'content-type': 'image/jpeg' } };
  let response = valid;
  const load = loader({ '@/lib/api-client': { apiClient: { get: async (...args) => { calls.push(args); return response; } } } });
  const { verificationEvidence } = load('src/features/agent/verification.ts');
  const abort = new AbortController();
  assert.equal(await verificationEvidence('agent', 2, abort.signal), 'data:image/jpeg;base64,/9j/');
  assert.deepEqual(calls, [['/verification/agent/documents/2', {
    signal: abort.signal, responseType: 'arraybuffer', headers: { Accept: 'image/jpeg,image/png,image/webp', 'Cache-Control': 'no-store' },
  }]]);
  await assert.rejects(verificationEvidence('agency', 0, abort.signal), /Invalid verification evidence reference/);
  assert.equal(calls.length, 1);
  response = { ...valid, headers: { 'content-type': 'text/html' } };
  await assert.rejects(verificationEvidence('agency', 1, abort.signal), /could not be displayed/);
  response = valid;
  abort.abort();
  await assert.rejects(verificationEvidence('agency', 1, abort.signal), /could not be displayed/);
});

test('the agent inbox navigates read notifications without another write and rejects stale sessions', async () => {
  const readIds = [], pushes = [];
  let current = true;
  let task;
  const destination = { pathname: '/agent', params: { view: 'ads' } };
  const items = [
    { id, title: 'Listing expired', readAt: new Date().toISOString(), createdAt: new Date().toISOString(), link: '/agent/ads' },
    { id: '507f1f77bcf86cd799439012', title: 'Listing renewed', readAt: null, createdAt: new Date().toISOString(), link: '/agent/ads' },
  ];
  const load = loader({
    'expo-router': { useRouter: () => ({ push: route => pushes.push(route) }) },
    '@/components/ui/Button': { Button: () => null },
    '@/features/agent/api': { agentApi: { readNotification: async id => { readIds.push(id); } } },
    '@/features/agent/hooks': {
      useAgentRead: () => ({ data: { items, unreadCount: 1 } }),
      useAgentAction: () => ({ run: (_key, write, success) => { task = write(new AbortController().signal).then(success); } }),
    },
    '@/features/agent/session': { isCurrentAgentSession: () => current },
    '@/features/auth/session-store': { useSession: select => select({ user: { id, role: 'agent' } }) },
    '@/features/push/destinations': { parsePushReference: value => value, pushDestination: () => destination },
    './shared': { Card: () => null, Feedback: () => null, Result: () => null, TextLine: () => null },
  });
  const { AgentNotifications } = load('src/components/agent/AgentNotifications.tsx');
  const screen = AgentNotifications({ session: {}, active: true });
  const result = screen.props.children.at(-1);
  const cards = result.props.children(result.props.query.data).props.children.at(-1);
  const open = index => cards[index].props.children.at(-1).props.onPress();
  open(0);
  assert.deepEqual(pushes, [destination]);
  assert.deepEqual(readIds, []);
  current = false;
  open(1);
  assert.deepEqual(readIds, []);
  current = true;
  open(1);
  await task;
  assert.deepEqual(readIds, [items[1].id]);
  assert.deepEqual(pushes, [destination, destination]);
});
