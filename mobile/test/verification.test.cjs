const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const source = (file) => readFileSync(path.join(__dirname, '../src', file), 'utf8');

test('agent and agency profiles open the shared authenticated verification screen', () => {
  assert.match(source('components/agent/Tools.tsx'), /open\('verification'\)/);
  assert.match(source('components/agent/Tools.tsx'), /open\('agency-verification'\)/);
  const screen = source('components/agent/Verification.tsx');
  assert.match(screen, /useAgentRead\(session, \['verification', kind\]/);
  assert.match(screen, /multipart\('post', endpoint/);
  assert.match(screen, /last\?\.reason/);
  assert.match(screen, /!request\.eligible/);
});

test('native public agency cards show badges only from the normalized backend flag', () => {
  assert.match(source('features/marketplace/api.ts'), /isVerified: agency\.isVerified === true/);
  assert.match(source('components/marketplace/DiscoveryCards.tsx'), /agency\.isVerified &&.*Verified agency/);
});
