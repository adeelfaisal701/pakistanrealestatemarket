import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const source = (path) => readFile(new URL("../src/" + path, import.meta.url), "utf8");

test("web promotion details come from the authorized server response and make pending policy explicit", async () => {
  const [credits, details, myAds] = await Promise.all([
    source("components/crm/PromotionCredits.tsx"),
    source("components/crm/PromotionTermDetails.tsx"),
    source("app/(dashboard)/agent/ads/page.tsx"),
  ]);
  assert.match(myAds, /promotion-credits\?advertisementId=/);
  assert.match(credits, /"\/advertisements\/" \+ advertisementId \+ "\/promotion"/);
  assert.match(credits, /window\.confirm\("Spend "/);
  assert.match(details, /promotion\.policyMessage/);
  assert.match(details, /Credit adjustment and eligible return are pending policy approval/);
  assert.doesNotMatch(credits, /apiClient\.post\([^\n]*\/change/);
});

test("admin revocation asks for confirmation and sends the current paid activation and request key", async () => {
  const admin = await source("components/admin/AdminPromotionRevocation.tsx");
  assert.match(admin, /name="reason" required/);
  assert.match(admin, /name="acknowledge" required/);
  assert.match(admin, /activationId: current\.activationId/);
  assert.match(admin, /acknowledgeNoCreditReturn: true/);
  assert.match(admin, /apiClient\.post\(endpoint \+ "\/revoke", \{ \.\.\.payload, key: key\.forInput/);
});
