import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
const source = (path) => readFile(new URL("../src/" + path, import.meta.url), "utf8");

test("web activation sends a package version and idempotency key without a client cost", async () => {
  const component = await source("components/crm/PromotionCredits.tsx");
  assert.match(component, /const payload = \{ advertisementId: ad\.id, package: choice\.key, packageVersion: choice\.version \}/);
  assert.match(component, /key: key\.forInput\(payload\)/);
  assert.match(component, /choice\.cost > history\.balance/);
  assert.match(component, /CreditHistory history=\{history\}/);
});

test("admin uses separate account search, a reasoned transaction, and explicit configuration", async () => {
  const component = await source("components/admin/AdminPromotionCredits.tsx");
  assert.match(component, /name="reason" required/);
  assert.match(component, /forInput\(\{ kind, selectedId, \.\.\.payload \}\)/);
  assert.match(component, /apiClient\.patch\(base \+ "\/packages\/" \+ option\.key/);
  assert.match(component, /"\/accounts\/agency\/" \+ selectedId \+ "\/manager"/);
});
