import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
const source = (path) => readFile(new URL("../src/" + path, import.meta.url), "utf8");

test("web verification submits private multipart evidence and uses the server status", async () => {
  const component = await source("components/crm/AgentVerification.tsx");
  assert.match(component, /new FormData\(form\)/);
  assert.match(component, /name="document"/);
  assert.match(component, /request\.status === "rejected" \|\| request\.status === "not_submitted"/);
  assert.match(component, /latest\?\.reason/);
  assert.match(await source("components/crm/AgentNotificationPanel.tsx"), /Open verification/);
});

test("admin review uses the request revision and opens evidence through an authenticated client", async () => {
  const component = await source("components/admin/AdminVerification.tsx");
  assert.match(component, /revision: request\.revision/);
  assert.match(component, /decision === "rejected" && !reason/);
  assert.match(component, /request\.attempts\.map/);
  assert.match(await source("lib/verification.ts"), /apiClient\.get<Blob>\(path, \{ responseType: "blob"/);
});

test("web public profile badges depend on API verification fields", async () => {
  const agent = await source("app/(public)/agents/[id]/agent-profile-client.tsx");
  const agency = await source("app/(public)/agencies/agencies-client.tsx");
  assert.match(agent, /agent\.isVerified &&/);
  assert.match(agency, /agency\.isVerified &&/);
});
