const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join, dirname } = require('node:path');
const test = require('node:test');
const ts = require('typescript');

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
const safeUrl = loadPureTypeScript('src/lib/safe-url.ts');

test('property-detail promotions use both exact placements in website order', () => {
  const screen = read('src/app/property/[id].tsx');
  const description = screen.indexOf("<Text accessibilityRole=\"header\" style={styles.descriptionTitle}>Property Description</Text>");
  const content = screen.indexOf('placement="property_detail_content"');
  const specifications = screen.indexOf('Property Specifications');
  const location = screen.indexOf('Approximate location');
  const similarPromotion = screen.indexOf('placement="property_detail_similar"');
  const similarProperties = screen.indexOf('<SimilarPropertiesSection property={property} />');
  assert.ok(description >= 0 && description < content);
  assert.ok(content < specifications);
  assert.ok(location >= 0 && location < similarPromotion);
  assert.ok(similarPromotion < similarProperties);
  assert.match(screen, /placement="property_detail_content"[\s\S]*layout="inline"/);
  assert.match(screen, /placement="property_detail_similar"[\s\S]*layout="feature"/);
});

test('detail serve context contains only public targeting fields', () => {
  const screen = read('src/app/property/[id].tsx');
  const placements = [...screen.matchAll(/<SponsoredSection[\s\S]*?\/>/g)].map((match) => match[0]);
  assert.equal(placements.length, 2);
  for (const placement of placements) {
    assert.match(placement, /context=\{\{ city: property\.location\.city, propertyType: property\.propertyType, purpose: property\.purpose \}\}/);
    assert.doesNotMatch(placement, /propertyId|\bid:|address|latitude|longitude|privateLocation|user|token/i);
  }
});

test('detail scrolling drives the property-specific visibility provider', () => {
  const screen = read('src/app/property/[id].tsx');
  assert.match(screen, /<PromotionVisibilityProvider>[\s\S]*<PropertyContent[\s\S]*<\/PromotionVisibilityProvider>/);
  assert.match(screen, /const notifyPromotionVisibility = usePromotionVisibilityNotifier\(\)/);
  assert.match(screen, /onScroll=\{\(event\) => \{[\s\S]*notifyPromotionVisibility\(\);[\s\S]*setSticky\(y >= agentBottom\.current\);[\s\S]*setActiveSection\(current\);[\s\S]*\}\}/);
  assert.match(screen, /scrollEventThrottle=\{100\}/);
});

test('property placements opt into a 600px lazy boundary and stable independent keys', () => {
  const screen = read('src/app/property/[id].tsx');
  const component = read('src/components/promotions/SponsoredSection.tsx');
  assert.equal((screen.match(/lazyFetchDistance=\{600\}/g) ?? []).length, 2);
  assert.match(component, /isWithinViewportDistance\(top, height, viewportHeight, lazyFetchDistance\)/);
  assert.match(component, /enabled: nearViewport/);
  assert.match(component, /queryKey: \['promotions', placement, city, propertyType, purpose\]/);
  assert.match(component, /staleTime: 5 \* 60_000/);
  assert.equal(impressions.isWithinViewportDistance(1400, 0, 800, 600), true);
  assert.equal(impressions.isWithinViewportDistance(1401, 0, 800, 600), false);
  assert.equal(impressions.isWithinViewportDistance(-601, 0, 800, 600), false);
});

test('one-second dwell resets on visibility loss and permits retry after failure', () => {
  let nextId = 0;
  const jobs = new Map();
  const delays = [];
  const schedule = (callback, delay) => {
    const id = ++nextId;
    jobs.set(id, callback);
    delays.push(delay);
    return id;
  };
  const cancel = (id) => jobs.delete(id);
  const runPending = () => {
    for (const [id, callback] of [...jobs]) {
      jobs.delete(id);
      callback();
    }
  };
  let ready = 0;
  const tracker = new impressions.ImpressionDwellTracker(1000, () => { ready += 1; }, schedule, cancel);
  tracker.update(true, true);
  tracker.update(true, true);
  assert.deepEqual(delays, [1000]);
  tracker.update(false, true);
  runPending();
  assert.equal(ready, 0);
  tracker.update(true, true);
  runPending();
  assert.equal(ready, 1);
  tracker.update(true, true);
  runPending();
  assert.equal(ready, 1);
  tracker.allowRetry();
  tracker.update(true, true);
  runPending();
  assert.equal(ready, 2);
  tracker.dispose();
});

test('backgrounding resets dwell and foregrounding rechecks visibility', () => {
  const screen = read('src/app/property/[id].tsx');
  const component = read('src/components/promotions/SponsoredSection.tsx');
  assert.equal((screen.match(/impressionDwellMs=\{1000\}/g) ?? []).length, 2);
  assert.equal((screen.match(/pauseImpressionsWhenBackgrounded/g) ?? []).length, 2);
  assert.match(component, /AppState\.addEventListener\('change'/);
  assert.match(component, /dwellRef\.current\?\.update\(false, false\)/);
  assert.match(component, /else checkVisibility\(\)/);
  assert.match(component, /isSufficientlyVisible\(top, height, viewportHeight\)/);
});

test('media and CTA share one validated non-blocking external action', () => {
  const component = read('src/components/promotions/SponsoredSection.tsx');
  assert.equal(safeUrl.safeExternalHttpUrl('https://example.com/campaign'), 'https://example.com/campaign');
  assert.equal(safeUrl.safeExternalHttpUrl('https://user:pass@example.com/campaign'), undefined);
  assert.equal(safeUrl.safeExternalHttpUrl('javascript:alert(1)'), undefined);
  assert.match(component, /const destination = useMemo\(\(\) => safeExternalHttpUrl\(campaign\.destinationUrl\)/);
  assert.match(component, /linkMedia && destination/);
  assert.match(component, /accessibilityRole="link"[\s\S]*onPress=\{open\}/);
  assert.match(component, /void trackPromotionEvent\(campaign\.id, 'click', placement\);\s*void Linking\.openURL\(destination\)\.catch/);
});

test('explicit layouts preserve image aspect ratio, identity fallback, and poster-only video', () => {
  const component = read('src/components/promotions/SponsoredSection.tsx');
  assert.match(component, /export type SponsoredLayout = 'inline' \| 'feature'/);
  assert.match(component, /resizeMode=\{layout \? 'contain' : 'cover'\}/);
  assert.match(component, /CampaignIdentity campaign=\{campaign\}/);
  assert.match(component, /logoFallback/);
  assert.match(component, /media\.kind === 'video' \? media\.posterUrl : media\.url/);
  assert.doesNotMatch(component, /video_view|video_complete|<Video|expo-video/);
  assert.match(component, /Video preview unavailable/);
});

test('detail promotions retain bearer-free transport and do not alter Home placement wiring', () => {
  const client = read('src/features/promotions/public-client.ts');
  const api = read('src/features/promotions/api.ts');
  const home = read('src/components/marketplace/MarketplaceHome.tsx');
  const sections = read('src/components/marketplace/HomeSections.tsx');
  assert.doesNotMatch(client, /Authorization|getToken|interceptors/);
  assert.match(api, /publicPromotionClient\.get/);
  assert.match(api, /publicPromotionClient\.post/);
  assert.match(home, /placement="home_featured"/);
  assert.match(sections, /placement="projects_section"/);
  assert.match(sections, /placement="agencies_section"/);
  assert.doesNotMatch(`${home}\n${sections}`, /property_detail_content|property_detail_similar|lazyFetchDistance|impressionDwellMs|linkMedia/);
});
