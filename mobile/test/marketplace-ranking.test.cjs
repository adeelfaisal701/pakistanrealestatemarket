const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const source = (file) => readFileSync(path.join(__dirname, '../src', file), 'utf8');

test('mobile Marketplace keeps the ranked API order and existing filters and pagination', () => {
  const adapter = source('features/marketplace/api.ts');
  const pageAdapter = adapter.slice(adapter.indexOf('export async function fetchPublicPropertiesPage'), adapter.indexOf('export interface PublicAgent'));
  assert.match(pageAdapter, /'\/properties', \{ params \}/);
  assert.match(pageAdapter, /\.map\(normalizePublicProperty\)/);
  assert.match(pageAdapter, /pagination: meta/);
  assert.doesNotMatch(pageAdapter, /\.sort\(|promotionPriority/);
  const search = source('features/marketplace/search.ts');
  assert.match(search, /area: fields\.keyword \|\| undefined/);
  assert.match(search, /sortBy: fields\.sortBy \|\| 'newest'/);
  assert.match(source('app/properties.tsx'), /queryFn: \(\) => fetchPublicPropertiesPage\(queryParams\)/);
});
