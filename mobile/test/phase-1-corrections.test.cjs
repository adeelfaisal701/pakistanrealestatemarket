const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join, dirname } = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { QueryClient, QueryObserver } = require('@tanstack/react-query');

const root = join(__dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

function loadPureTypeScript(path) {
  const filename = join(root, path);
  const output = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  const execute = new Function('exports', 'require', 'module', '__filename', '__dirname', output);
  execute(module.exports, require, module, filename, dirname(filename));
  return module.exports;
}

const impressions = loadPureTypeScript('src/features/promotions/impression-policy.ts');
const queryState = loadPureTypeScript('src/lib/query-presentation.ts');
const safeUrl = loadPureTypeScript('src/lib/safe-url.ts');

test('a mounted off-screen campaign does not emit an impression', async () => {
  let sends = 0;
  const result = await impressions.recordVisibleImpression({
    top: 900,
    height: 200,
    viewportHeight: 800,
    key: 'home:a',
    deduplicator: new impressions.ImpressionDeduplicator(),
    send: async () => { sends += 1; return true; },
  });
  assert.equal(result, 'offscreen');
  assert.equal(sends, 0);
});

test('sponsored cards use screen-relative measurement and Home scroll notifications', () => {
  const sponsored = read('src/components/promotions/SponsoredSection.tsx');
  const home = read('src/components/marketplace/MarketplaceHome.tsx');
  assert.match(sponsored, /measureInWindow/);
  assert.match(sponsored, /usePromotionVisibilityListener\(checkVisibility\)/);
  assert.match(sponsored, /recordVisibleImpression/);
  assert.match(home, /onScroll=\{notifyPromotionVisibility\}/);
  assert.match(home, /scrollEventThrottle=\{100\}/);
});

test('a sufficiently visible campaign emits one impression and ordinary rerenders do not duplicate it', async () => {
  let sends = 0;
  const deduplicator = new impressions.ImpressionDeduplicator();
  const input = {
    top: 500,
    height: 200,
    viewportHeight: 800,
    key: 'home:a',
    deduplicator,
    now: 10_000,
    send: async () => { sends += 1; return true; },
  };
  assert.equal(await impressions.recordVisibleImpression(input), 'sent');
  assert.equal(await impressions.recordVisibleImpression(input), 'deduplicated');
  assert.equal(sends, 1);
});

test('a successful impression is deduplicated for 30 minutes', async () => {
  let sends = 0;
  const deduplicator = new impressions.ImpressionDeduplicator();
  const send = async () => { sends += 1; return true; };
  const base = { top: 0, height: 100, viewportHeight: 800, key: 'projects:a', deduplicator, send };
  assert.equal(await impressions.recordVisibleImpression({ ...base, now: 1_000 }), 'sent');
  assert.equal(await impressions.recordVisibleImpression({ ...base, now: 1_000 + impressions.IMPRESSION_WINDOW_MS - 1 }), 'deduplicated');
  assert.equal(await impressions.recordVisibleImpression({ ...base, now: 1_000 + impressions.IMPRESSION_WINDOW_MS }), 'sent');
  assert.equal(sends, 2);
});

test('a failed impression can retry and different campaigns do not suppress each other', async () => {
  const attempts = [];
  const deduplicator = new impressions.ImpressionDeduplicator();
  const visible = { top: 10, height: 100, viewportHeight: 800, deduplicator, now: 2_000 };
  assert.equal(await impressions.recordVisibleImpression({ ...visible, key: 'home:a', send: async () => { attempts.push('a-fail'); return false; } }), 'failed');
  assert.equal(await impressions.recordVisibleImpression({ ...visible, key: 'home:a', send: async () => { attempts.push('a-retry'); return true; } }), 'sent');
  assert.equal(await impressions.recordVisibleImpression({ ...visible, key: 'home:b', send: async () => { attempts.push('b'); return true; } }), 'sent');
  assert.deepEqual(attempts, ['a-fail', 'a-retry', 'b']);
});

test('query presentation preserves cached content across refresh failures and clears the warning after success', () => {
  assert.deepEqual(queryState.queryPresentation({ isPending: false, isError: true, isRefetchError: false, hasData: false }), {
    showLoading: false, showBlockingError: true, showContent: false, showRefreshWarning: false,
  });
  assert.deepEqual(queryState.queryPresentation({ isPending: false, isError: false, isRefetchError: false, hasData: true }), {
    showLoading: false, showBlockingError: false, showContent: true, showRefreshWarning: false,
  });
  assert.deepEqual(queryState.queryPresentation({ isPending: false, isError: true, isRefetchError: true, hasData: true }), {
    showLoading: false, showBlockingError: false, showContent: true, showRefreshWarning: true,
  });
  assert.deepEqual(queryState.queryPresentation({ isPending: false, isError: false, isRefetchError: false, hasData: true }), {
    showLoading: false, showBlockingError: false, showContent: true, showRefreshWarning: false,
  });
});

test('installed React Query keeps cached data through failure and a successful retry clears the warning', async () => {
  let mode = 'success';
  let value = 'initial';
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const observer = new QueryObserver(client, {
    queryKey: ['phase-1d-refresh'],
    queryFn: async () => {
      if (mode === 'failure') throw new Error('refresh failed');
      return value;
    },
  });
  const unsubscribe = observer.subscribe(() => undefined);
  await observer.refetch();
  assert.equal(observer.getCurrentResult().data, 'initial');

  mode = 'failure';
  await observer.refetch();
  const failed = observer.getCurrentResult();
  assert.equal(failed.data, 'initial');
  assert.equal(queryState.queryPresentation({ isPending: failed.isPending, isError: failed.isError, isRefetchError: failed.isRefetchError, hasData: failed.data !== undefined }).showRefreshWarning, true);

  mode = 'success';
  value = 'updated';
  await observer.refetch();
  const recovered = observer.getCurrentResult();
  assert.equal(recovered.data, 'updated');
  assert.equal(queryState.queryPresentation({ isPending: recovered.isPending, isError: recovered.isError, isRefetchError: recovered.isRefetchError, hasData: recovered.data !== undefined }).showRefreshWarning, false);
  unsubscribe();
});

test('agency entry points identify the capped results as featured agencies', () => {
  assert.match(read('src/components/marketplace/HomeSections.tsx'), /action="Featured Agencies"/);
  assert.match(read('src/components/marketplace/SiteFooter.tsx'), /label="Featured Agencies"/);
  assert.match(read('src/app/agencies/index.tsx'), /title="Featured Agencies"/);
  assert.doesNotMatch(`${read('src/components/marketplace/HomeSections.tsx')}\n${read('src/components/marketplace/SiteFooter.tsx')}`, /View All Agencies/);
});

test('payment-plan destinations accept safe HTTP URLs and reject unsafe or malformed values', () => {
  assert.equal(safeUrl.safeExternalHttpUrl('https://example.com/api/v1/projects/media/plan.pdf'), 'https://example.com/api/v1/projects/media/plan.pdf');
  assert.equal(safeUrl.safeExternalHttpUrl('javascript:alert(1)'), undefined);
  assert.equal(safeUrl.safeExternalHttpUrl('data:text/plain,test'), undefined);
  assert.equal(safeUrl.safeExternalHttpUrl('https://user:pass@example.com/plan.pdf'), undefined);
  assert.equal(safeUrl.safeExternalHttpUrl('/api/v1/projects/media/plan.pdf'), undefined);
  assert.match(read('src/app/projects/[slug].tsx'), /View Payment Plan/);
});

test('discovery back navigation has a cold-entry Home fallback', () => {
  assert.match(read('src/components/marketplace/DiscoveryScreen.tsx'), /router\.canGoBack\(\) \? router\.back\(\) : router\.replace\('\/home'\)/);
});

test('promotion transport is isolated from the bearer-token API client', () => {
  const client = read('src/features/promotions/public-client.ts');
  const api = read('src/features/promotions/api.ts');
  assert.match(client, /axios\.create/);
  assert.doesNotMatch(client, /getToken|Authorization|interceptors/);
  assert.match(api, /publicPromotionClient\.get/);
  assert.match(api, /publicPromotionClient\.post/);
  assert.doesNotMatch(api, /\bapiClient\.(get|post)/);
});

test('optional promotions reserve no loading or blocking-error space', () => {
  const sponsored = read('src/components/promotions/SponsoredSection.tsx');
  assert.match(sponsored, /if \(presentation\.showLoading \|\| presentation\.showBlockingError \|\| !campaigns\.length\) return null/);
});

