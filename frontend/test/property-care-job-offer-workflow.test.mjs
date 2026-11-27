import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

const adminDetail = source("../src/components/admin/maintenance/AdminMaintenanceRequestDetail.tsx");
const dispatch = source("../src/components/care-ops/OpsDispatch.tsx");
const technicianWorkspace = source("../src/components/technician/TechnicianWorkspace.tsx");
const technicianDetail = source("../src/components/technician/TechnicianJobDetail.tsx");
const customerDetail = source("../src/components/maintenance/customer/CustomerMaintenanceDetail.tsx");
const customerProfile = source("../src/components/maintenance/customer/CustomerTechnicianProfile.tsx");

test("Care Operations presents assignment as a job offer and gates it on quotation approval", () => {
  assert.match(adminDetail, /Send job offer/);
  assert.match(adminDetail, /request\.quotation\?\.status !== "approved"/);
  assert.match(dispatch, /selected\.quotationStatus !== "approved"/);
  assert.match(dispatch, /Job offer sent\. Awaiting technician acceptance\./);
  assert.doesNotMatch(dispatch, /Technician assigned\. Awaiting their acceptance\./);
});

test("technician workspace exposes pending offers with authenticated accept and reject actions", () => {
  assert.match(technicianWorkspace, /label: "Job Offers"/);
  assert.match(technicianDetail, /Accept job offer/);
  assert.match(technicianDetail, /apiClient\.post\(`\$\{endpoint\}\/accept`\)/);
  assert.match(technicianDetail, /apiClient\.post\(`\$\{endpoint\}\/reject`, \{ reason \}\)/);
});

test("customer can open an owner-scoped technician profile only from an accepted request", () => {
  assert.match(customerDetail, /href=\{`\/care\/requests\/\$\{request\.id\}\/technician`\}/);
  assert.match(customerProfile, /apiClient\.get<ApiEnvelope<CustomerMaintenanceRequest>>\(`\/maintenance\/requests\/\$\{encodeURIComponent\(requestId\)\}`\)/);
  assert.match(customerProfile, /Technician confirmation pending/);
  assert.match(customerProfile, /technician\.skills/);
  assert.match(customerProfile, /technician\.serviceAreas/);
});
