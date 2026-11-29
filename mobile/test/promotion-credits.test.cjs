const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const source = (file) => readFileSync(path.join(__dirname, '../src', file), 'utf8');

test('mobile uses separate signed-in wallets and retry keys without sending a price', () => {
  const screen = source('components/agent/PromotionCredits.tsx');
  assert.match(screen, /useAgentRead\(session, \['promotion-credits', kind, page\]/);
  assert.match(screen, /const payload = \{ advertisementId: selectedAd, package: choice\.key, packageVersion: choice\.version \}/);
  assert.match(screen, /pending\.current\?\.fingerprint === fingerprint \? pending\.current\.key/);
  assert.match(screen, /write\('post', endpoint \+ '\/activate'/);
  assert.match(screen, /available credits/);
  assert.match(source('components/agent/Tools.tsx'), /open\('agency-promotion-credits'\)/);
});
