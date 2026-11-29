const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

test('mobile My Ads uses the authenticated listing actions and history', () => {
  const source = readFileSync(path.join(__dirname, '../src/components/agent/Listings.tsx'), 'utf8');
  assert.match(source, /<AdvertisementCard[^\n]*lifecycle=\{<AvailabilityControls/);
  assert.match(source, /<ListingCard[^\n]*lifecycle=\{<AvailabilityControls/);
  assert.match(source, /useAgentRead\(session, \['availability-history', id\]/);
  assert.match(source, /action\.run\('listing:' \+ id/);
  assert.match(source, /write\('post', path \+ '\/renew'/);
  assert.match(source, /write\('patch', path \+ '\/availability\/confirm'/);
});
