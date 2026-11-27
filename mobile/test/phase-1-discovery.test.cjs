const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');

const root = join(__dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

test('the protected property search screen remains byte-for-byte unchanged', () => {
  const source = read('src/app/properties.tsx');
  const hash = createHash('sha256').update(source).digest('hex');
  assert.equal(hash, '42010e484a192f835c22e3b501287b459f8b0b8fd7333d0f7cb13529c539c6dc');
});

test('Home renders only the three approved Phase 1 promotion placements', () => {
  const home = read('src/components/marketplace/MarketplaceHome.tsx');
  const sections = read('src/components/marketplace/HomeSections.tsx');
  assert.match(home, /placement="home_featured"/);
  assert.match(sections, /placement="agencies_section"/);
  assert.match(sections, /placement="projects_section"/);
  assert.doesNotMatch(`${home}\n${sections}`, /placement="listings_inline"/);
});

test('promotion requests use the backend serve and event contracts', () => {
  const api = read('src/features/promotions/api.ts');
  assert.match(api, /publicPromotionClient\.get<ApiEnvelope<PromotionServeResponse>>\('\/promotions\/serve'/);
  assert.match(api, /publicPromotionClient\.post\('\/promotions\/events'/);
  for (const field of ['campaignId', 'type', 'placement', 'device', 'visitorId']) {
    assert.match(api, new RegExp(`\\b${field}\\b`));
  }
  assert.match(api, /device: 'mobile'/);
});

test('agent, agency, and project destinations are real Expo Router screens', () => {
  for (const path of [
    'src/app/agents/index.tsx',
    'src/app/agents/[id].tsx',
    'src/app/agencies/index.tsx',
    'src/app/agencies/profile.tsx',
    'src/app/projects/index.tsx',
    'src/app/projects/[slug].tsx',
  ]) {
    assert.equal(existsSync(join(root, path)), true, `${path} should exist`);
    assert.doesNotMatch(read(path), /LaterNotice/);
  }
});

test('directory API calls use stable agent IDs, exact agency names, and project slugs', () => {
  const api = read('src/features/marketplace/api.ts');
  const routes = read('src/features/marketplace/routes.ts');
  assert.match(api, /\/users\/public\/agents\/\$\{encodeURIComponent\(id\)\}/);
  assert.match(api, /'\/agencies\/public'/);
  assert.match(api, /params: \{ name: normalizedName \}/);
  assert.match(api, /\/projects\/\$\{encodeURIComponent\(normalizedSlug\)\}/);
  assert.match(routes, /agentHref = \(id: string\)/);
  assert.match(routes, /agencyHref = \(name: string\)/);
  assert.match(routes, /projectHref = \(slug: string\)/);
});
