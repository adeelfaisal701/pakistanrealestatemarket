const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const file = resolve(process.cwd(), 'src/lib/marketplace-label.ts');
const source = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const moduleFixture = { exports: {} };
new Function('exports', source)(moduleFixture.exports);
const { marketplaceLabel, marketplaceDisplayData } = moduleFixture.exports;

test('removes fixture labels without changing publication or verification states', () => {
  assert.equal(marketplaceLabel('[Demo] Park-facing plot'), 'Park-facing plot');
  assert.equal(marketplaceLabel('Canal Terraces (Demo)'), 'Canal Terraces');
  assert.equal(marketplaceLabel('Canal & Courtyard Realty (Demo)'), 'Canal & Courtyard Realty');
  for (const label of ['Verified', 'Featured', 'Available', 'Expired', 'Coming Soon', 'Demolition permit']) {
    assert.equal(marketplaceLabel(label), label);
  }
});

test('display mapping preserves lookup keys, credentials and source objects', () => {
  const original = { data: [{ title: '[Demo] Shop', slug: 'phase6-demo-shop', name: 'Avenue Keys Advisory (Demo)',
    email: 'agent@ghar-safar-demo.example', status: 'published', images: ['/api/v1/properties/images/demo.png'] }] };
  const display = marketplaceDisplayData(original);
  assert.deepEqual(display.data[0], { ...original.data[0], title: 'Shop' });
  assert.equal(original.data[0].title, '[Demo] Shop');
  assert.equal(marketplaceDisplayData({ message: 'Your demo listing was renewed for 14 days.' }).message,
    'Your listing was renewed for 14 days.');
});
