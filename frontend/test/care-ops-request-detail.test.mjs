import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../src/components/admin/maintenance/AdminMaintenanceRequestDetail.tsx", import.meta.url),
  "utf8",
);

test("Care Operations request detail uses the registered admin maintenance API", () => {
  assert.match(
    source,
    /const endpoint = `\/admin\/maintenance\/requests\/\$\{encodeURIComponent\(id\)\}`;/,
  );
  assert.doesNotMatch(source, /`\/care-ops\/requests\/\$\{encodeURIComponent\(id\)\}`/);
  assert.match(source, /`\$\{endpoint\}\/eligible-technicians`/);
  assert.match(source, /apiClient\.post\(`\$\{endpoint\}\/assign`/);
});

test("assignment success is shown only after the API returns the updated request", () => {
  const response = source.indexOf("const { data } = await action();");
  const hydrate = source.indexOf("hydrate(data.data);", response);
  const success = source.indexOf("setNotice(success);", hydrate);
  const failure = source.indexOf("setActionError(getApiErrorMessage(requestError));", success);

  assert.ok(response >= 0);
  assert.ok(hydrate > response);
  assert.ok(success > hydrate);
  assert.ok(failure > success);
});
