import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = (path) => readFile(new URL("../src/" + path, import.meta.url), "utf8");

test("My Ads exposes server-driven availability actions in both existing views", async () => {
  const [ads, inventory, controls] = await Promise.all([
    source("app/(dashboard)/agent/ads/page.tsx"),
    source("components/crm/AgentListingInventory.tsx"),
    source("components/crm/ListingAvailability.tsx"),
  ]);
  assert.match(ads, /<ListingAvailability propertyId=\{ad\.propertyId\}/);
  assert.match(inventory, /<ListingAvailability[\s\S]*propertyId=\{listing\._id\}/);
  assert.match(controls, /apiClient\.post.*path \+ "\/renew"/);
  assert.match(controls, /apiClient\.patch.*path \+ "\/availability\/confirm"/);
  assert.match(controls, /disabled=\{busy\}/);
  assert.doesNotMatch(controls, /Date\.now\(/);
});

test("admin can filter and inspect history with read-only controls", async () => {
  const grid = await source("components/admin/PropertyModerationGrid.tsx");
  assert.match(grid, /params: \{[\s\S]*agentOrAgency[\s\S]*expiryStatus/);
  assert.match(grid, /<ListingAvailability propertyId=\{property\.id\} availability=\{property\.availability\} \/>/);
});
