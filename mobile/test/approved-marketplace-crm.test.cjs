const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');

const read = path => readFileSync(resolve(__dirname, '..', 'src', path), 'utf8');

test('Marketplace adds Requirements after Buy and Rent using the same pill styles', () => {
  const hero = read('components/marketplace/HomeHero.tsx');
  assert.match(hero, /purpose === 'Sale' \? 'Buy' : 'Rent'[\s\S]*?router\.push\('\/requirements'\)\} style=\{styles\.purposeOption\}/);
});

test('Requirements reads the public feed and submits only for signed-in buyers or agents', () => {
  const screen = read('app/requirements.tsx');
  assert.match(screen, /publicInteractionClient\.get\('\/requirements\/marketplace'/);
  assert.match(screen, /status === 'signedIn' && \(role === 'agent' \|\| role === 'buyer'\)/);
  assert.match(screen, /role === 'agent' \? '\/requirements\/agent\/own' : '\/requirements\/buyer'/);
  assert.match(screen, /sessionGeneration: generation/);
  assert.match(screen, /await apiClient\.post\(.*\/publish/);
});

test('My Ads hosts both existing sections and the CRM bell opens Notifications separately from Calls', () => {
  const workspace = read('components/agent/AgentWorkspace.tsx');
  const listings = read('components/agent/Listings.tsx');
  assert.match(workspace, /<AgentAds\b/);
  assert.match(listings, /accessibilityLabel="My Ads"/);
  assert.match(listings, /label: 'Advertisements'.*label: 'Listings'/);
  assert.doesNotMatch(workspace, /<AgentMenuItem label="(?:My Listings|Notifications)"/);
  assert.match(workspace, /onNotifications=\{\(\) => open\('notifications'\)\}/);
  assert.match(workspace, /label="Calls".*onPress=\{\(\) => open\('inbox'\)\}/);
  assert.doesNotMatch(workspace, /<AgentMenuItem label="Client Requirements"/);
  assert.match(workspace, /view === 'requirements' \? <AgentRequirements\b/);
});
