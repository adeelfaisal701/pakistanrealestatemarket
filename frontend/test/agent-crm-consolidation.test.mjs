import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const base = import.meta.url;

test("web My Ads renders the existing inventory and advertisement views", () => {
  const source = readFileSync(new URL("../src/app/(dashboard)/agent/ads/page.tsx", base), "utf8");
  assert.ok(source.includes("<AgentListingInventory"));
  assert.ok(source.includes("<AgentAdvertisements"));
  assert.ok(source.includes("showAdvertisement"));
  assert.ok(source.includes("onClick={onShowInventory}"));
});

test("web agent bell and Calls use separate navigation", () => {
  const source = readFileSync(new URL("../src/components/crm/AgentSidebar.tsx", base), "utf8");
  assert.ok(source.includes("<AgentNotificationPanel />"));
  assert.ok(source.includes("href: \"/agent/calls\""));
  assert.ok(!source.includes("href: \"/agent/listings\""));
  assert.ok(!source.includes("href: \"/agent/requirements\""));
});

test("web notification panel uses the signed-in notification feed and mark-read endpoint", () => {
  const source = readFileSync(new URL("../src/components/crm/AgentNotificationPanel.tsx", base), "utf8");
  assert.ok(source.includes("\"/notifications\""));
  assert.ok(source.includes("/read"));
  assert.ok(source.includes("No notifications."));
  assert.ok(source.includes("Retry"));
});
