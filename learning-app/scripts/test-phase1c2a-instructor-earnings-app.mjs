import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath) => readFile(path.join(root, relativePath), "utf8");

const [instructorData, adminData, instructorPage, adminPage, navigation, migration] = await Promise.all([
  read("app/lib/instructor/earnings.ts"),
  read("app/lib/admin/commercial-operations.ts"),
  read("app/dashboard/instructor/earnings/page.tsx"),
  read("app/dashboard/admin/commercial/page.tsx"),
  read("app/components/learning-shell-navigation.tsx"),
  read("supabase/migrations/20260904000000_add_instructor_earnings_visibility.sql"),
]);

assert.match(instructorData, /get_own_learning_instructor_earnings/);
assert.match(instructorData, /list_own_learning_instructor_earning_events/);
assert.doesNotMatch(instructorData, /createAdminClient/);
assert.match(adminData, /^import "server-only";/m);
assert.match(adminData, /createAdminClient\(\)\.rpc\("list_learning_commercial_operations"/);
const instructorPresentation = await read("app/dashboard/instructor/earnings/earnings-overview.tsx");
assert.match(instructorPage, /isApprovedInstructor\(\)/);
assert.match(instructorPage, /getOwnInstructorEarnings\(\)/);
const panel = await read("app/components/instructor/payout-request-panel.tsx");
const requests = await read("app/api/instructor/payout-requests/route.ts");
assert.match(instructorPage, /const requestsEnabled = process\.env\.LEARNING_LIVE_PAYOUT_BATCH_APPROVAL_ENABLED === "true"/);
assert.match(instructorPage, /payoutRequestsEnabled=\{requestsEnabled\}/);
assert.match(instructorPresentation, /<PayoutRequestPanel [^>]*enabled=\{payoutRequestsEnabled\}/);
assert.match(panel, /if \(!enabled \|\| busy !== null\) return/);
assert.match(panel, /onClick=\{submitRequest\} disabled=\{busy !== null \|\| !enabled\}/);
assert.match(requests, /process\.env\.LEARNING_LIVE_PAYOUT_BATCH_APPROVAL_ENABLED === "true"/);
assert.match(requests, /function POST\([\s\S]*?if \(!isLearningBrowserOrigin\(request\)\)[\s\S]*?if \(!requestFeatureEnabled\(\)\) return/);
assert.doesNotMatch(instructorPresentation, /<button[^>]*>[^<]*(withdraw|payout|transfer)/i);
assert.match(adminPage, /listCommercialOperations\(user\.id\)/);
assert.match(adminPage, /const batchApprovalEnabled = process\.env\.LEARNING_LIVE_PAYOUT_BATCH_APPROVAL_ENABLED === "true"/);
assert.match(adminPage, /const batchSubmissionEnabled = process\.env\.LEARNING_LIVE_PAYOUT_BATCH_SUBMISSION_ENABLED === "true"/);
assert.match(adminPage, /batchApprovalEnabled && <section id="commercial-live-batches"/);
assert.doesNotMatch(adminPage, /api\.paystack\.co|\.from\("resource_pilot"\)/);
assert.match(navigation, /href="\/dashboard\/instructor\/earnings"/);
assert.match(navigation, /href="\/dashboard\/admin\/commercial"/);
assert.match(migration, /grant execute on function public\.get_own_learning_instructor_earnings\(\),public\.list_own_learning_instructor_earning_events\(\) to authenticated,postgres,service_role;/);
assert.match(migration, /grant execute on function public\.list_learning_commercial_operations\(uuid,integer\) to postgres,service_role;/);
assert.doesNotMatch(migration, /grant execute on function public\.list_learning_commercial_operations\(uuid,integer\) to authenticated/);

console.log("PASS Phase 1C2A instructor earnings app boundaries");
