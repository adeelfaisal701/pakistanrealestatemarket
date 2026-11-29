const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const source = (file) => readFileSync(path.join(__dirname, '../src', file), 'utf8');

test('mobile My Ads opens scoped promotion details and reads the backend term and pending policy', () => {
  const ads = source('components/agent/Listings.tsx');
  const credits = source('components/agent/PromotionCredits.tsx');
  assert.match(ads, /open\('promotion-credits', ad\.id\)/);
  assert.match(credits, /'\/advertisements\/' \+ advertisementId \+ '\/promotion'/);
  assert.match(credits, /promotion\.remainingMs/);
  assert.match(credits, /promotion\.policyMessage/);
  assert.match(credits, /confirm\('Activate promotion\?'/);
  assert.doesNotMatch(credits, /write\([^\n]*\/change/);
});
