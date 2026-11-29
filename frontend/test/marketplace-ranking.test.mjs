import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("web Marketplace passes filters and sort through and renders the server page order", async () => {
  const adapter = await readFile(new URL("../src/lib/public-properties.ts", import.meta.url), "utf8");
  const catalog = await readFile(new URL("../src/app/(public)/properties/properties-client.tsx", import.meta.url), "utf8");
  const pageAdapter = adapter.slice(adapter.indexOf("export async function fetchPublicPropertiesPage"), adapter.indexOf("export async function fetchPublicProperty("));
  assert.match(pageAdapter, /"\/properties", \{ params \}/);
  assert.match(pageAdapter, /properties: response\.data\.data\.map\(normalizePublicProperty\)/);
  assert.match(pageAdapter, /pagination: response\.data\.meta/);
  assert.doesNotMatch(pageAdapter, /\.sort\(|promotionPriority/);
  assert.match(catalog, /area: filters\.keyword \|\| undefined/);
  assert.match(catalog, /sortBy: filters\.sortBy \|\| "newest"/);
  assert.match(catalog, /setProperties\(result\.properties\)/);
});
