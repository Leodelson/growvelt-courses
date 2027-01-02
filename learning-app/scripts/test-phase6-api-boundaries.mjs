import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

// Execute real route handlers with fake authenticated clients. Every provider
// and database operation is captured here; no hosted credentials or writes.
const root = new URL("../", import.meta.url);
const userId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
const noticeId = "00000000-0000-4000-8000-000000000003";
let actor = null;
let clientCalls = 0;
let adminCalls = 0;
let intakeError = null;
let supportError = null;
let workspaceError = null;
let scheduledAlerts = 0;
let alertDrains = 0;
let pendingCourse = null;
const operations = [];
const providerCalls = [];

function client() {
  return {
    auth: { getUser: async () => ({ data: { user: actor }, error: null }) },
    async rpc(name, args) {
      operations.push({ rpc: name, args });
      if (invitationActions.some(item => item.rpc === name)) return { data: [{invitation_id:1}], error: workspaceError };
      if (managementCases.some(item => item.rpc === name)) return { data: [], error: workspaceError };
      if (name === "submit_public_learning_inquiry") return { data: [], error: intakeError };
      if (["submit_own_instructor_application", "create_own_learning_provider_organization", "create_own_learning_company_workspace"].includes(name)) return { data: [], error: workspaceError };
      if (name === "is_growvelt_learning_admin") return { data: actor?.role === "admin", error: null };
      if (name === "is_approved_growvelt_instructor") return { data: actor?.role === "instructor", error: null };
      if (["create_learning_support_case", "post_learning_support_message", "resolve_learning_support_case"].includes(name)) return { data: noticeId, error: supportError };
      if (name === "assign_learning_company_course" && actor?.role !== "companyAdmin") return { data: null, error: { code: "42501" } };
      return { data: [], error: null };
    },
    from(table) {
      const operation = { table, filters: [] };
      operations.push(operation);
      const result = { data: [], error: table === "newsletter_subscribers" ? intakeError : null, count: 0 };
      const query = {
        select() { return query; },
        update(value) { operation.update = value; return query; },
        upsert(value) { operation.upsert = value; return query; },
        insert(value) { operation.insert = value; return query; },
        eq(key, value) { operation.filters.push([key, value]); return query; },
        is() { return query; }, or() { return query; }, order() { return query; }, limit() { return query; },
        maybeSingle: async () => ({ data: table === "learning_courses" ? pendingCourse : null, error: null }),
        single: async () => ({ data: { id: noticeId }, error: null }),
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
      };
      return query;
    },
  };
}

function load(path, mocks = {}, env = {}) {
  const sourceUrl = new URL(path, root);
  const requireFromSource = createRequire(sourceUrl);
  const source = readFileSync(sourceUrl, "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const moduleValue = { exports: {} };
  vm.runInNewContext(compiled, {
    module: moduleValue, exports: moduleValue.exports, URL, Request, Response, Headers, FormData, AbortSignal, TextDecoder, Buffer, console,
    process: { env: { TURNSTILE_SECRET_KEY: "local-test-value", CRON_SECRET: "local-cron-secret", ...env } },
    fetch: async (...args) => { providerCalls.push(args); throw new Error("Provider access forbidden in this suite"); },
    require: id => id in mocks ? mocks[id] : id in shared ? shared[id] : requireFromSource(id),
  }, { filename: fileURLToPath(sourceUrl) });
  return moduleValue.exports;
}

const shared = {};
shared["@/app/lib/email/instructor-notifications"] = { sendOrganizationInvitationEmail: async () => { throw new Error("Unexpected invitation email"); } };
shared["@/app/lib/email/company-notifications"] = { sendCompanyInvitationEmail: async () => { throw new Error("Unexpected invitation email"); } };
shared["@/app/lib/security/request-origin"] = load("app/lib/security/request-origin.ts");
shared["@/app/lib/security/json-body"] = load("app/lib/security/json-body.ts");
shared["@/app/lib/support/chat-config"] = load("app/lib/support/chat-config.ts");
shared["@/app/lib/email/admin-submission-runtime"] = {scheduleAdminSubmissionAlerts(){scheduledAlerts++;},async drainAdminSubmissionAlerts(){alertDrains++;return{state:"checked",accepted:0};}};
shared["@/app/lib/email/email-center"] = load("app/lib/email/email-center.ts", {"./email-rich": load("app/lib/email/email-rich.ts")});
shared["@/app/lib/email/email-center-authorization"] = load("app/lib/email/email-center-authorization.ts", {"server-only":{}});
shared["@/app/lib/email/email-center-render"] = { renderEmailCenterMessage: () => "fixture email preview" };
shared["@/app/lib/email/email-center-runtime"] = { emailCenterSenderAddress: () => undefined, emailCenterRelease: () => ({enabled:false}) };
shared["@/app/lib/email/email-center-provider-usage"] = {
  hasEmailCenterProviderHeadroom: async () => { throw new Error("Unexpected email provider usage check"); },
};
shared["@/app/lib/email/email-center-broadcast-worker"] = {};
shared["@/app/lib/email/email-center-account-worker"] = {};
shared["@/app/lib/email/email-center-consent-worker"] = {};
shared["@/app/lib/supabase/server"] = { createClient: async () => { clientCalls++; return client(); } };
shared["@/app/lib/supabase/admin"] = { createAdminClient: () => { adminCalls++; return client(); } };
shared["@/app/lib/email/growvelt-email-template"] = { renderGrowveltEmail: () => "mock-email" };
shared["@/app/lib/email/payment-notifications"] = {
  getOrderNotificationContext: async () => { throw new Error("Unexpected payment notification lookup"); },
  sendPaymentNotification: async () => { throw new Error("Unexpected payment notification"); },
};
shared["@/app/lib/payments/refund-initiation-error"] = { PaystackRefundFundingError: class PaystackRefundFundingError extends Error {} };
shared["@/app/lib/admin/instructor-payout-transfer"] = Object.fromEntries([
  "approveInstructorLivePayoutBatch", "finalizeInstructorLivePayoutBatchOtp",
  "recoverInstructorLivePayoutBatch", "submitInstructorLivePayoutBatch",
  "approveInstructorTestPayout", "recoverInstructorTestPayout",
  "submitInstructorTestPayout",
].map(name => [name, async () => { throw new Error("Payout operations are forbidden in this suite"); }]));
shared["@/app/lib/site-urls.mjs"] = { learningAbsoluteUrl: path => new URL(path, "https://www.growvelt.com").href };
shared["@/app/lib/learning/notification-retention"] = { LOGIN_NOTIFICATION_KIND: "login", LOGIN_NOTIFICATION_RETENTION_MS: 86400000 };
shared["@/app/lib/auth/login-activity"] = { recordLearningSignIn: async () => providerCalls.push("login-activity") };
shared["@/app/lib/payments/paystack"] = {
  PaystackLiveBalancePreflightError: class PaystackLiveBalancePreflightError extends Error {},
  getPaystackConfig: () => ({ mode: "test", callbackUrl: "https://www.growvelt.com/payments/paystack/callback", checkoutEnabled: true }),
  getPaystackTestConfig: () => ({}),
  requirePaystackLiveRefundsEnabled: () => {},
  requirePaystackTestRefundsEnabled: () => {},
  initializePaystackLiveTransaction: async () => { throw new Error("No payments allowed"); },
  initializePaystackTestTransaction: async () => { throw new Error("No payments allowed"); },
  createPaystackTestTransferRecipient: async () => { throw new Error("No transfers allowed"); },
  resolvePaystackTestAccount: async () => { throw new Error("No bank requests allowed"); },
};
shared["@/app/lib/payments/currency-quote"] = load("app/lib/payments/currency-quote.ts");
const forbidFinancialCall = () => { throw new Error("Unexpected financial operation in boundary test"); };
shared["@/app/lib/payments/usd-reference-rate"] = { getUsdReferenceRate: forbidFinancialCall };
shared["@/app/lib/payments/test-usd-reconciliation"] = { ownTestUsdOrder: forbidFinancialCall, reconcileTestUsdOrder: forbidFinancialCall };
shared["@/app/lib/resources/market"] = { resourceEvent: async payload => {
  assert.deepEqual(Object.keys(payload), ["padding"]);
  return null;
} };
shared["@/app/lib/payments/paystack-config"] = { paystackCallbackForRequest: (_url, callback) => callback };
shared["@/app/lib/payments/company-reversal-plan"] = {
  planCompanySeatReversal: async () => { throw new Error("Invalid request body must be rejected before reversal planning"); },
};
shared["@/app/lib/payments/company-bank-settlement-core"] = {
  validateCompanyBankSettlementEvidence: () => { throw new Error("Invalid request body must be rejected before settlement validation"); },
};
shared["@/app/lib/company/payment-status"] = {
  getCompanyPaymentForManager: async () => { throw new Error("Invalid request body must be rejected before company payment lookup"); },
};

const { isSameOriginRequest, isLearningBrowserOrigin } = shared["@/app/lib/security/request-origin"];
const hosts = ["https://www.growvelt.com", "https://learn.growvelt.com", "https://www.learn.growvelt.com"];
for (const host of hosts) {
  assert.equal(isSameOriginRequest(new Request(host + "/api/example", { headers: { Origin: host } })), true);
  assert.equal(isSameOriginRequest(new Request(host + "/api/example", { headers: { "Sec-Fetch-Site": "same-origin" } })), true);
  assert.equal(isSameOriginRequest(new Request(host + "/api/example")), true, "non-browser calls still require route-level authentication");
  for (const origin of [...hosts.filter(value => value !== host), "https://jobs.growvelt.com", "https://evil.invalid", "null", host + ".evil.invalid"]) {
    assert.equal(isSameOriginRequest(new Request(host + "/api/example", { headers: { Origin: origin } })), false);
  }
  for (const site of ["same-site", "cross-site", "none"]) {
    assert.equal(isSameOriginRequest(new Request(host + "/api/example", { headers: { "Sec-Fetch-Site": site } })), false);
  }
}
const workerOrigin = "https://growvelt-learning-production.late-smoke-33c0.workers.dev";
for (const publicOrigin of ["https://www.growvelt.com", "https://growvelt.com"]) {
  assert.equal(isLearningBrowserOrigin(new Request(workerOrigin + "/api/example", { headers: { Origin: publicOrigin, "Sec-Fetch-Site": "same-origin" } })), true,
    `${publicOrigin} may reach the Cloudflare production Worker`);
}
assert.equal(isLearningBrowserOrigin(new Request(workerOrigin + "/api/example", { headers: { Origin: "https://jobs.growvelt.com", "Sec-Fetch-Site": "same-site" } })), false,
  "Careers remains outside the Learning origin allowlist");
const nextConfigSource = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
assert.match(nextConfigSource, /serverActions:\s*\{[\s\S]*?allowedOrigins:\s*\["growvelt\.com",\s*"www\.growvelt\.com"\]/,
  "Server Actions trust only Learning's public apex and canonical host behind the Worker");
assert.doesNotMatch(nextConfigSource, /allowedOrigins:\s*\[[^\]]*\*\.growvelt\.com/s,
  "Server Actions must not trust arbitrary Growvelt subdomains");

const invitationActions = [
  {path:"app/api/company/invitations/[invitationId]/accept/route.ts",rpc:"respond_to_learning_company_invitation",args:{p_invitation_id:1,p_response:"accepted"},denied:409},
  {path:"app/api/company/invitations/[invitationId]/decline/route.ts",rpc:"respond_to_learning_company_invitation",args:{p_invitation_id:1,p_response:"declined"},denied:409},
  {path:"app/api/company/workspaces/[workspaceId]/invitations/[invitationId]/cancel/route.ts",rpc:"cancel_learning_company_invitation",args:{p_workspace_id:1,p_invitation_id:1},denied:403},
  {path:"app/api/company/workspaces/[workspaceId]/members/[memberId]/remove/route.ts",rpc:"remove_learning_company_member",args:{p_workspace_id:1,p_member_id:otherId},denied:403},
  {path:"app/api/instructor/organization-invitations/[invitationId]/accept/route.ts",rpc:"accept_own_learning_provider_organization_invitation",args:{p_invitation_id:1},denied:409},
  {path:"app/api/instructor/organization-invitations/[invitationId]/decline/route.ts",rpc:"decline_own_learning_provider_organization_invitation",args:{p_invitation_id:1},denied:409},
  {path:"app/api/instructor/organizations/[organizationId]/invitations/[invitationId]/cancel/route.ts",rpc:"cancel_own_learning_provider_organization_invitation",args:{p_organization_id:1,p_invitation_id:1},denied:403},
];
const managementCases = [
  {path:"app/api/instructor/organizations/[organizationId]/profile/route.ts",limit:32768,rpc:"update_own_learning_provider_organization_profile",status:201,payload:{headline:"A course provider",description:"A".repeat(80),contactEmail:"test@example.invalid"}},
  {path:"app/api/instructor/organizations/[organizationId]/members/[memberId]/revoke/route.ts",limit:4096,rpc:"revoke_own_learning_provider_organization_member",status:200,payload:{reason:"Membership ended"}},
  {path:"app/api/instructor/organizations/[organizationId]/invitations/route.ts",limit:4096,rpc:"create_learning_provider_organization_invitation",status:201,payload:{email:"test@example.invalid",role:"instructor"}},
  {path:"app/api/company/workspaces/[workspaceId]/invitations/route.ts",limit:4096,rpc:"create_learning_company_invitation",status:201,payload:{email:"test@example.invalid",role:"member"}},
];
const routes = [
  ["app/api/learning/admin/emails/route.ts", ["POST"]],
  ["app/api/admin/provider-verifications/[organizationId]/review/route.ts", ["POST"]],
  ["app/api/admin/instructor-applications/[userId]/review/route.ts", ["POST"]],
  ["app/api/admin/payments/refund/route.ts", ["POST"]],
  ["app/api/admin/payments/recover/route.ts", ["POST"]],
  ["app/api/admin/payments/refund/recover/route.ts", ["POST"]],
  ["app/api/admin/payments/dispute/recover/route.ts", ["POST"]],
  ["app/api/admin/payments/company-recovery-receipts/route.ts", ["POST"]],
  ["app/api/admin/payments/company-reversal/commit-test/route.ts", ["POST"]],
  ["app/api/admin/payments/company-settlement/reconcile-bank/route.ts", ["POST"]],
  ["app/api/admin/payments/company-settlement/record-live/route.ts", ["POST"]],
  ["app/api/admin/payments/company-transfer-evidence/route.ts", ["POST"]],
  ["app/api/admin/commercial/payout-batches/approve/route.ts", ["POST"]],
  ["app/api/admin/commercial/payout-batches/finalize-live-otp/route.ts", ["POST"]],
  ["app/api/admin/commercial/payout-batches/recover-live/route.ts", ["POST"]],
  ["app/api/admin/commercial/payout-batches/submit-live/route.ts", ["POST"]],
  ["app/api/admin/commercial/payout-items/approve/route.ts", ["POST"]],
  ["app/api/admin/commercial/payout-items/recover-test/route.ts", ["POST"]],
  ["app/api/admin/commercial/payout-items/reprocess-event/route.ts", ["POST"]],
  ["app/api/admin/commercial/payout-items/submit-test/route.ts", ["POST"]],
  ["app/api/learning/support/route.ts", ["POST"]],
  ["app/api/learning/support/[id]/route.ts", ["POST", "PATCH"]],
  ["app/api/learning/notifications/route.ts", ["PATCH"]],
  ["app/api/learning/email/preferences/route.ts", ["POST"]],
  ["app/api/auth/login-activity/route.ts", ["POST"]],
  ["app/api/auth/delete-account/route.ts", ["POST"]],
  ["app/api/company/workspaces/[workspaceId]/assignments/route.ts", ["POST"]],
  ["app/api/company/workspaces/[workspaceId]/purchases/route.ts", ["POST"]],
  ["app/api/company/payments/paystack/reconcile/route.ts", ["POST"]],
  ["app/api/inquiries/route.ts", ["POST"]],
  ["app/api/newsletter/subscribe/route.ts", ["POST"]],
  ["app/api/auth/verify-turnstile/route.ts", ["POST"]],
  ["app/api/instructor/payout-profile/route.ts", ["POST", "DELETE"]],
  ["app/api/instructor/organizations/[organizationId]/profile/media/route.ts", ["POST"]],
  ["app/api/instructor/organizations/[organizationId]/verification/route.ts", ["POST"]],
  ["app/api/payments/paystack/initialize/route.ts", ["POST"]],
  ["app/api/payments/paystack/reconcile/route.ts", ["POST"]],
  ["app/api/instructor/courses/[courseId]/notify-submission/route.ts", ["POST"]],
  ["app/api/instructor/application/route.ts", ["POST"]],
  ["app/api/instructor/organizations/route.ts", ["POST"]],
  ["app/api/company/workspaces/route.ts", ["POST"]],
  ...managementCases.map(({path}) => [path,["POST"]]),
  ...invitationActions.map(({path}) => [path,["POST"]]),
];
const payoutRoutes = new Set([
  "app/api/admin/commercial/payout-batches/approve/route.ts",
  "app/api/admin/commercial/payout-batches/finalize-live-otp/route.ts",
  "app/api/admin/commercial/payout-batches/recover-live/route.ts",
  "app/api/admin/commercial/payout-batches/submit-live/route.ts",
  "app/api/admin/commercial/payout-items/approve/route.ts",
  "app/api/admin/commercial/payout-items/recover-test/route.ts",
  "app/api/admin/commercial/payout-items/reprocess-event/route.ts",
  "app/api/admin/commercial/payout-items/submit-test/route.ts",
]);
const payoutEnvironment = {
  LEARNING_LIVE_PAYOUT_BATCH_APPROVAL_ENABLED: "true",
  LEARNING_LIVE_PAYOUT_BATCH_SUBMISSION_ENABLED: "true",
  LEARNING_LIVE_PAYOUT_BATCH_OTP_ENABLED: "true",
  LEARNING_LIVE_PAYOUT_BATCH_RECONCILIATION_ENABLED: "true",
};
const boundedBodyEnvironment = {
  "app/api/admin/payments/company-recovery-receipts/route.ts": { PAYMENTS_LIVE_COMPANY_RECOVERY_RECEIPT_RECORDING_ENABLED: "true" },
  "app/api/admin/payments/company-reversal/commit-test/route.ts": { PAYMENTS_TEST_COMPANY_REVERSAL_COMMIT_ENABLED: "true" },
  "app/api/admin/payments/company-settlement/reconcile-bank/route.ts": { PAYMENTS_LIVE_COMPANY_BANK_RECONCILIATION_ENABLED: "true" },
  "app/api/admin/payments/company-settlement/record-live/route.ts": { PAYMENTS_LIVE_COMPANY_SETTLEMENT_RECORDING_ENABLED: "true" },
  "app/api/admin/payments/company-transfer-evidence/route.ts": { PAYMENTS_LIVE_COMPANY_TRANSFER_EVIDENCE_RECORDING_ENABLED: "true" },
  "app/api/auth/delete-account/route.ts": { NEXT_PUBLIC_SUPABASE_URL: "https://local-test.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "local-test-key" },
};
const handlers = new Map(routes.map(([path]) => [path, load(path, {}, {
  ...(payoutRoutes.has(path) ? payoutEnvironment : {}),
  ...(boundedBodyEnvironment[path] ?? {}),
})]));
const subscriptionCheckoutMocks = {
  "server-only": {},
  "@/app/lib/payments/paystack": {
    getPaystackTestConfig: () => ({ callbackUrl: "https://www.growvelt.com/payments/paystack/callback" }),
    getPaystackLiveConfig: () => ({ callbackUrl: "https://www.growvelt.com/payments/paystack/callback" }),
  },
  "@/app/lib/payments/paystack-subscriptions": {
    initializePaystackTestSubscriptionCheckout: async () => { throw new Error("Provider access forbidden in this suite"); },
    initializePaystackLiveSubscriptionCheckout: async () => { throw new Error("Provider access forbidden in this suite"); },
    PaystackTestSubscriptionCheckoutError: class PaystackTestSubscriptionCheckoutError extends Error {},
    PaystackLiveSubscriptionCheckoutError: class PaystackLiveSubscriptionCheckoutError extends Error {},
  },
  "@/app/lib/subscriptions/feature": {
    canStartTestSubscriptionCheckout: () => true,
    canUsePrivateTestSubscriptionCheckout: () => true,
    canStartLiveSubscriptionCheckout: () => true,
  },
};
const testSubscriptionCheckout = load("app/lib/payments/learning-test-subscription-checkout.ts", subscriptionCheckoutMocks);
const liveSubscriptionCheckout = load("app/lib/payments/learning-live-subscription-checkout.ts", subscriptionCheckoutMocks);
const webhookSignatures = [];
const paystackWebhook = load("app/api/payments/paystack/webhook/route.ts", {
  "@/app/lib/payments/paystack": {
    digestPaystackPayload: () => "synthetic-digest",
    getPaystackConfig: () => ({ mode: "test", secretKey: "synthetic-secret" }),
    isPaystackCompanyReversalEvent: () => false,
    parsePaystackChargeSuccess: () => null,
    parsePaystackCompanyChargeSuccess: () => null,
    parsePaystackCompanyReversalNotice: () => null,
    parsePaystackDisputeEvent: () => null,
    parsePaystackRefundEvent: () => null,
    parsePaystackTestTransferEvent: () => null,
    parsePaystackTransferEvent: () => null,
    verifyPaystackCompanyTransaction: async () => { throw new Error("Webhook fixture must not call Paystack"); },
    verifyPaystackLiveSubscriptionTransaction: async () => { throw new Error("Webhook fixture must not call Paystack"); },
    verifyPaystackSignature: (rawBody, signature, secret) => {
      webhookSignatures.push({ rawBody, signature, secret });
      return signature === "fixture-signature" && secret === "synthetic-secret";
    },
    verifyPaystackTestSubscriptionTransaction: async () => { throw new Error("Webhook fixture must not call Paystack"); },
    verifyPaystackTransaction: async () => { throw new Error("Webhook fixture must not call Paystack"); },
  },
  "@/app/lib/payments/paystack-subscription-core": {
    parsePaystackLiveSubscriptionWebhook: () => null,
    parsePaystackTestSubscriptionWebhook: () => null,
  },
  "@/app/lib/subscriptions/feature": {
    canProcessLiveSubscriptionEvents: () => false,
    canProcessTestSubscriptionEvents: () => false,
  },
  "@/app/lib/email/payment-notifications": {
    getOrderNotificationContext: async () => null,
    paymentOperationsRecipient: () => "ops@example.invalid",
    sendPaymentNotification: async () => { throw new Error("Webhook fixture must not send email"); },
  },
  "@/app/lib/company/payment-exceptions": {
    recordCompanyPaymentManualReview: async () => false,
  },
});
const context = { params: Promise.resolve({ id: noticeId, workspaceId: "1", organizationId: "1", invitationId: "1", memberId: otherId, userId: otherId }) };
const request = (method, headers = { Origin: hosts[0] }, body = {}) => new Request(hosts[0] + "/api/local-fixture", { method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

for (const path of ["app/api/inquiries/route.ts", "app/api/newsletter/subscribe/route.ts", "app/api/auth/verify-turnstile/route.ts"]) {
  for (const [type, body, status] of [["text/plain", "{}", 415], ["application/json", "{broken", 400], ["application/json", JSON.stringify({ padding: "x".repeat(33000) }), 413]]) {
    const before = [clientCalls, adminCalls, operations.length, providerCalls.length];
    const invalid = new Request(hosts[0] + "/api/local-fixture", { method: "POST", headers: { Origin: hosts[0], "Content-Type": type }, body });
    assert.equal((await handlers.get(path).POST(invalid)).status, status, `${path}: invalid/oversized JSON`);
    assert.deepEqual([clientCalls, adminCalls, operations.length, providerCalls.length], before, "invalid body rejected before backend/provider access");
  }
}

actor = { id: userId, email: "admin@growvelt.com", email_confirmed_at:"2026-10-22", role: "admin" };
const boundedRoutes = [
  ...managementCases.map(({path,limit}) => [path,"POST",limit]),
  ["app/api/admin/payments/company-recovery-receipts/route.ts", "POST", 4096],
  ["app/api/admin/payments/company-reversal/commit-test/route.ts", "POST", 32768],
  ["app/api/admin/payments/company-settlement/reconcile-bank/route.ts", "POST", 8192],
  ["app/api/admin/payments/company-settlement/record-live/route.ts", "POST", 1024],
  ["app/api/admin/payments/company-transfer-evidence/route.ts", "POST", 1024],
  ["app/api/auth/delete-account/route.ts", "POST", 8192],
  ["app/api/company/payments/paystack/reconcile/route.ts", "POST", 1024],
  ["app/api/company/workspaces/[workspaceId]/assignments/route.ts", "POST", 1024],
  ["app/api/company/workspaces/[workspaceId]/purchases/route.ts", "POST", 32768],
  ["app/api/instructor/organizations/[organizationId]/profile/media/route.ts", "POST", 1024],
  ["app/api/instructor/organizations/[organizationId]/verification/route.ts", "POST", 16384],
  ["app/api/payments/paystack/initialize/route.ts", "POST", 4096],
  ["app/api/payments/paystack/reconcile/route.ts", "POST", 1024],
  ["app/api/learning/admin/emails/route.ts", "POST", 32768],
  ["app/api/learning/support/route.ts", "POST", 32768],
  ["app/api/learning/support/[id]/route.ts", "POST", 32768],
  ["app/api/learning/notifications/route.ts", "PATCH", 1024],
  ["app/api/learning/email/preferences/route.ts", "POST", 1024],
  ["app/api/admin/provider-verifications/[organizationId]/review/route.ts", "POST", 16384],
  ["app/api/admin/instructor-applications/[userId]/review/route.ts", "POST", 16384],
  ["app/api/admin/payments/refund/route.ts", "POST", 16384],
  ["app/api/admin/payments/recover/route.ts", "POST", 1024],
  ["app/api/admin/payments/refund/recover/route.ts", "POST", 1024],
  ["app/api/admin/payments/dispute/recover/route.ts", "POST", 1024],
  ["app/api/admin/commercial/payout-batches/approve/route.ts", "POST", 4096],
  ["app/api/admin/commercial/payout-batches/finalize-live-otp/route.ts", "POST", 1024],
  ["app/api/admin/commercial/payout-batches/recover-live/route.ts", "POST", 1024],
  ["app/api/admin/commercial/payout-batches/submit-live/route.ts", "POST", 1024],
  ["app/api/admin/commercial/payout-items/approve/route.ts", "POST", 1024],
  ["app/api/admin/commercial/payout-items/recover-test/route.ts", "POST", 1024],
  ["app/api/admin/commercial/payout-items/reprocess-event/route.ts", "POST", 1024],
  ["app/api/admin/commercial/payout-items/submit-test/route.ts", "POST", 1024],
  ["app/api/instructor/application/route.ts", "POST", 65536],
  ["app/api/instructor/organizations/route.ts", "POST", 4096],
  ["app/api/company/workspaces/route.ts", "POST", 4096],
];
for (const [path, method, limit] of boundedRoutes) {
  for (const [type, body, status] of [
    ["text/plain", "{}", 415], ["application/json", "{broken", 400],
    ...["null", "[]", '"text"', "true", "12"].map(value => ["application/json", value, 400]),
    ["application/json", JSON.stringify({padding: "x".repeat(limit)}), 413],
  ]) {
    const beforeAdmin = adminCalls, beforeOps = operations.length, beforeProvider = providerCalls.length;
    const invalid = new Request(hosts[0] + "/api/local-fixture", { method, headers: { Origin: hosts[0], "Content-Type": type, "Content-Length": "1" }, body });
    const rejected = await handlers.get(path)[method](invalid, context);
    assert.equal(rejected.status, status, `${path}: invalid or oversized body`);
    assert.match(rejected.headers.get("cache-control"), /no-store/);
    assert.equal(adminCalls, beforeAdmin, "invalid body never creates the privileged client");
    assert.equal(providerCalls.length, beforeProvider);
    assert.ok(operations.slice(beforeOps).every(op => op.rpc === "is_growvelt_learning_admin"), "authentication/role checks may run, but no mutation or content query");
  }
}
// Subscription checkout helpers are the actual handlers behind three thin
// API route wrappers. Keep their auth-before-body and streamed-byte boundary
// covered too; provider and privileged database calls remain synthetic.
for (const [name, handler] of [
  ["test", requestValue => testSubscriptionCheckout.handleLearningTestSubscriptionCheckout(requestValue, { privateTestOnly: false })],
  ["live", requestValue => liveSubscriptionCheckout.handleLearningLiveSubscriptionCheckout(requestValue)],
]) {
  actor = null;
  const unauthenticated = request("POST");
  Object.defineProperty(unauthenticated, "body", { get() { throw new Error("subscription checkout must authenticate before reading body"); } });
  assert.equal((await handler(unauthenticated)).status, 401, `${name} subscription checkout authenticates before body reads`);
  actor = { id: userId, email: "learner@example.invalid", role: "learner" };
  for (const [type, body, status] of [
    ["text/plain", "{}", 415],
    ["application/json", "{broken", 400],
    ["application/json", "[]", 400],
    ["application/json", JSON.stringify({ padding: "x".repeat(1025) }), 413],
  ]) {
    const beforeAdmin = adminCalls, beforeOps = operations.length, beforeProvider = providerCalls.length;
    const invalid = new Request(hosts[0] + "/api/payments/paystack/subscriptions/initialize", {
      method: "POST", headers: { Origin: hosts[0], "Content-Type": type, "Content-Length": "1" }, body,
    });
    const rejected = await handler(invalid);
    assert.equal(rejected.status, status, `${name} subscription checkout rejects invalid or oversized JSON`);
    assert.match(rejected.headers.get("cache-control"), /no-store/);
    assert.equal(adminCalls, beforeAdmin, `${name} invalid body never creates the privileged client`);
    assert.equal(operations.length, beforeOps, `${name} invalid body never calls a database RPC`);
    assert.equal(providerCalls.length, beforeProvider, `${name} invalid body never reaches a provider`);
  }
  const valid = new Request(hosts[0] + "/api/payments/paystack/subscriptions/initialize", {
    method: "POST", headers: { Origin: hosts[0], "Content-Type": "application/json" },
    body: JSON.stringify({ planId: noticeId, requestId: otherId }),
  });
  const beforeValid = operations.length;
  assert.equal((await handler(valid)).status, 503, `${name} valid bounded JSON reaches the isolated reservation fixture`);
  assert.ok(operations.slice(beforeValid).some(operation => operation.rpc === (name === "test" ? "begin_own_learning_test_subscription_checkout" : "begin_own_learning_live_subscription_checkout")));

  // The Learning forwarder calls the production Worker URL while preserving
  // the canonical browser origin. Accept that exact trusted pairing for both
  // Test and Live subscription checkout; Careers must remain rejected.
  const forwarded = new Request("https://growvelt-learning-production.late-smoke-33c0.workers.dev/api/payments/paystack/subscriptions/initialize", {
    method: "POST",
    headers: { Origin: "https://www.growvelt.com", "sec-fetch-site": "same-origin", "Content-Type": "application/json" },
    body: JSON.stringify({ planId: noticeId, requestId: otherId }),
  });
  const beforeForwarded = operations.length;
  assert.equal((await handler(forwarded)).status, 503, `${name} checkout accepts the trusted Learning forwarder and reaches its reservation fixture`);
  assert.ok(operations.slice(beforeForwarded).some(operation => operation.rpc === (name === "test" ? "begin_own_learning_test_subscription_checkout" : "begin_own_learning_live_subscription_checkout")));

  const crossSite = new Request("https://growvelt-learning-production.late-smoke-33c0.workers.dev/api/payments/paystack/subscriptions/initialize", {
    method: "POST",
    headers: { Origin: "https://jobs.growvelt.com", "sec-fetch-site": "same-site", "Content-Type": "application/json" },
    body: JSON.stringify({ planId: noticeId, requestId: otherId }),
  });
  const beforeCrossSite = operations.length;
  const beforeCrossSiteAdmin = adminCalls;
  assert.equal((await handler(crossSite)).status, 403, `${name} checkout rejects the Careers origin`);
  assert.equal(operations.length, beforeCrossSite, `${name} cross-site requests cannot reserve a subscription`);
  assert.equal(adminCalls, beforeCrossSiteAdmin, `${name} cross-site requests cannot create the privileged client`);
}
actor = { id: userId, email: "instructor@example.invalid", role: "instructor" };
const payoutProfile = handlers.get("app/api/instructor/payout-profile/route.ts");
for (const [type, body, status] of [
  ["text/plain", "{}", 415],
  ["application/json", JSON.stringify({ padding: "x".repeat(1024) }), 413],
]) {
  const beforeOperations = operations.length;
  const beforeProviders = providerCalls.length;
  const invalid = new Request(hosts[0] + "/api/local-fixture", {
    method: "POST",
    headers: { Origin: hosts[0], "Content-Type": type, "Content-Length": "1" },
    body,
  });
  assert.equal((await payoutProfile.POST(invalid)).status, status, "payout profile rejects invalid or oversized JSON after instructor authorization");
  assert.deepEqual(operations.slice(beforeOperations).map(operation => operation.rpc), ["is_approved_growvelt_instructor"]);
  assert.equal(providerCalls.length, beforeProviders, "invalid payout profile body never reaches payment providers");
}
actor = { id: userId, email: "admin@growvelt.com", email_confirmed_at: "2026-10-22", role: "admin" };
for (const [path, params, payload, rpc] of [
  ["app/api/admin/provider-verifications/[organizationId]/review/route.ts", { organizationId: "1" }, { decision: "verified", note: "" }, "review_learning_provider_organization_verification"],
  ["app/api/admin/instructor-applications/[userId]/review/route.ts", { userId: otherId }, { decision: "rejected", reviewNote: "Please add more teaching details." }, "review_instructor_application"],
]) {
  const beforeReview = operations.length;
  assert.equal((await handlers.get(path).POST(request("POST", undefined, payload), { params: Promise.resolve(params) })).status, 200, `${path}: authorized admin review remains available`);
  assert.deepEqual(operations.slice(beforeReview).map(operation => operation.rpc), ["is_growvelt_learning_admin", rpc], `${path}: confirm admin before the review mutation`);
}
actor = { id: userId, email: "admin@growvelt.com", email_confirmed_at: "2026-10-22", role: "admin" };
for (const [publicOrigin, decision] of [
  ["https://www.growvelt.com", "approved"],
  ["https://www.growvelt.com", "rejected"],
  ["https://growvelt.com", "approved"],
  ["https://growvelt.com", "rejected"],
]) {
  const beforeReview = operations.length;
  const forwardedReviewRequest = new Request(`${workerOrigin}/api/admin/instructor-applications/${otherId}/review`, {
    method: "POST",
    headers: { Origin: publicOrigin, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" },
    body: JSON.stringify({ decision, reviewNote: "Cloudflare forwarding regression fixture." }),
  });
  const response = await handlers.get("app/api/admin/instructor-applications/[userId]/review/route.ts").POST(forwardedReviewRequest, { params: Promise.resolve({ userId: otherId }) });
  assert.equal(response.status, 200, `Learning Worker accepts the public-origin ${decision} review request`);
  assert.deepEqual(operations.slice(beforeReview).map(operation => operation.rpc).filter(Boolean), ["is_growvelt_learning_admin", "review_instructor_application"]);
}
for (const [path, code] of [
  ["app/api/admin/payments/refund/route.ts", "invalid_request"],
  ["app/api/admin/payments/recover/route.ts", "invalid_reference"],
  ["app/api/admin/payments/refund/recover/route.ts", "invalid_request"],
  ["app/api/admin/payments/dispute/recover/route.ts", "invalid_request"],
  ["app/api/admin/commercial/payout-batches/approve/route.ts", "invalid_request"],
  ["app/api/admin/commercial/payout-batches/finalize-live-otp/route.ts", "invalid_request"],
  ["app/api/admin/commercial/payout-batches/recover-live/route.ts", "invalid_request"],
  ["app/api/admin/commercial/payout-batches/submit-live/route.ts", "invalid_request"],
  ["app/api/admin/commercial/payout-items/approve/route.ts", "invalid_request"],
  ["app/api/admin/commercial/payout-items/recover-test/route.ts", "invalid_request"],
  ["app/api/admin/commercial/payout-items/reprocess-event/route.ts", "invalid_request"],
  ["app/api/admin/commercial/payout-items/submit-test/route.ts", "invalid_request"],
]) {
  const response = await handlers.get(path).POST(request("POST", undefined, {}), context);
  assert.equal(response.status, 400, `${path}: valid bounded JSON still reaches field validation`);
  assert.equal((await response.json()).code, code);
}
for (const [path, methods] of routes) {
  for (const method of methods) {
    for (const headers of [{ Origin: "https://jobs.growvelt.com" }, { Origin: "https://evil.invalid" }, { "Sec-Fetch-Site": "same-site" }]) {
      const before = [clientCalls, adminCalls, operations.length, providerCalls.length];
      assert.equal((await handlers.get(path)[method](request(method, headers), context)).status, 403, `${path} ${method}`);
      assert.deepEqual([clientCalls, adminCalls, operations.length, providerCalls.length], before, `${path}: reject before backend/provider work`);
    }
  }
}

const email = handlers.get(routes[0][0]);
for (const user of [null, { id: userId, role: "learner" }, { id: userId, role: "instructor" }, {id:userId,role:"admin",email:"other@growvelt.com",email_confirmed_at:"2026-10-22"}, {id:userId,role:"admin",email:"admin@growvelt.com"}, {id:userId,role:"learner",email:"admin@growvelt.com",email_confirmed_at:"2026-10-22"}]) {
  actor = user;
  const before = adminCalls;
  assert.equal((await email.GET()).status, 403);
  const forbidden = request("POST", undefined, { action: "create" });
  Object.defineProperty(forbidden, "body", { get() { throw new Error("must not parse a forbidden request"); } });
  assert.equal((await email.POST(forbidden)).status, 403);
  assert.equal(adminCalls, before, "Email Center denies other roles before using the service role");
}

actor = { id: userId, email: "test@example.invalid", email_confirmed_at:"2026-10-22", role: "learner" };
const notices = handlers.get("app/api/learning/notifications/route.ts");
let before = operations.length;
assert.equal((await notices.PATCH(request("PATCH", undefined, { id: noticeId, userId: otherId }))).status, 204);
const change = operations[before];
assert.equal(change.table, "learning_notifications");
assert.deepEqual(change.filters, [["id", noticeId], ["user_id", userId]], "notification updates scope to the authenticated owner");
before = operations.length;
assert.equal((await notices.PATCH(request("PATCH", undefined, { id: "not-a-uuid" }))).status, 400);
assert.equal(operations.length, before);
const preferences = handlers.get("app/api/learning/email/preferences/route.ts");
before = operations.length;
assert.equal((await preferences.POST(request("POST", undefined, { marketingOptIn: false, userId: otherId }))).status, 200);
assert.equal(operations[before].rpc, "set_learning_email_preference");
assert.equal(operations[before].args.p_user_id, userId, "email preferences cannot target another user");
assert.equal(operations[before].args.p_source, "settings");

// Exact 1 KiB JSON is supported; one additional byte is rejected, even when
// the payload includes a valid notification ID or preference value.
for (const [route, method, payload] of [[notices, "PATCH", {id: noticeId}], [preferences, "POST", {marketingOptIn: false}]]) {
  const base = JSON.stringify({...payload, padding: ""});
  const exact = JSON.stringify({...payload, padding: "x".repeat(1024 - base.length)});
  assert.equal((await route[method](new Request(hosts[0] + "/api/local-fixture", {method, headers:{Origin:hosts[0], "Content-Type":"application/json"}, body:exact}))).status, method === "PATCH" ? 204 : 200);
  assert.equal((await route[method](new Request(hosts[0] + "/api/local-fixture", {method, headers:{Origin:hosts[0], "Content-Type":"application/json"}, body:exact + " "}))).status, 413);
}
const support = handlers.get("app/api/learning/support/route.ts");
const thread = handlers.get("app/api/learning/support/[id]/route.ts");
// Public Learning requests arrive at the Worker with the browser origin intact.
for (const [route, method, expected] of [[support, "POST", 201], [thread, "POST", 204], [thread, "PATCH", 204]]) {
  for (const origin of ["https://www.growvelt.com", "https://growvelt.com", "https://jobs.growvelt.com"]) {
    const forwarded = new Request(workerOrigin + "/api/learning/support", {
      method, headers: { Origin: origin, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" },
      body: JSON.stringify({topic: "courses", subject: "Test course", message: "I need help finding my course."}),
    });
    assert.equal((await route[method](forwarded, context)).status, origin === "https://jobs.growvelt.com" ? 403 : expected);
  }
}
// Maximum fields with JSON escaping remain within the byte envelope.
const maxMessage = '"'.repeat(5000);
assert.equal((await support.POST(request("POST", undefined, {topic:"courses",subject:'"'.repeat(160),message:maxMessage,userId:otherId}))).status, 201);
const escapedSupport = '{"topic":"courses","subject":"' + '\\u0061'.repeat(160) + '","message":"' + '\\u0061'.repeat(5000) + '"}';
assert.equal((await support.POST(new Request(hosts[0] + "/api/local-fixture", {method:"POST",headers:{Origin:hosts[0],"Content-Type":"application/json"},body:escapedSupport}))).status,201,"full Unicode-escaped maximum-length support fields remain compatible");
before = operations.length;
assert.equal((await thread.POST(request("POST", undefined, {message:maxMessage,userId:otherId,sender_role:"support"}), context)).status, 204);
assert.deepEqual(Object.keys(operations[before].args).sort(), ["p_conversation_id", "p_message"], "caller cannot supply the sender or target user");
assert.equal(operations[before].args.p_conversation_id, noticeId);
for (const [code, status] of [["42501",403],["22023",429],["XX000",503]]) {
  supportError = {code};
  assert.equal((await thread.POST(request("POST", undefined, {message:"Please check my course."}),context)).status,status);
  assert.equal((await thread.PATCH(request("PATCH"),context)).status,code === "42501" ? 403 : 503);
}
supportError = null;
const beforeInvalidThread = operations.length;
assert.equal((await thread.POST(request("POST",undefined,{message:"test"}),{params:Promise.resolve({id:"invalid"})})).status,404);
assert.equal(operations.length,beforeInvalidThread);
actor = {id:userId,email:"admin@growvelt.com",email_confirmed_at:"2026-10-22",role:"admin"};
assert.equal((await email.POST(request("POST",undefined,{action:"save",id:noticeId,revision:0,document:{sender:"learning",mode:"marketing",audience:"learners",recipients:[],subject:'"'.repeat(160),headline:'"'.repeat(160),message:'"'.repeat(4000),personalized:false,buttonText:"",buttonUrl:"",bell:false}}))).status,201);
for (const address of ["admin@growvelt.com","nduleonardc@gmail.com"]) {
  actor={id:userId,email:address,email_confirmed_at:"2026-10-22",role:"admin"};
  assert.equal((await email.GET(new Request(hosts[0] + "/api/learning/admin/emails"))).status,200,"both permitted confirmed admins can load Email Center");
  const beforePreview=adminCalls;
  const document={sender:"partnerships",mode:"marketing",audience:"all",recipients:[],subject:"Learning news",headline:"",message:"A message for our Learning community.",personalized:false,buttonText:"",buttonUrl:"",bell:false};
  assert.equal((await email.POST(request("POST",undefined,{action:"preview",document}))).status,200);
  assert.equal(adminCalls,beforePreview,"preview does not use privileged recipient access");
  assert.equal((await email.POST(request("POST",undefined,{action:"send",confirmation:"SEND LEARNING EMAILS"}))).status,503,"real and legacy sending stay closed");
  assert.equal(adminCalls,beforePreview,"send gate stops before creating a privileged client");
  assert.equal((await email.POST(request("POST",undefined,{action:"save",id:"invalid",revision:0,document}))).status,400);
  assert.equal((await email.POST(request("POST",undefined,{action:"review",id:noticeId,revision:1}))).status,200);
}

const assignments = handlers.get("app/api/company/workspaces/[workspaceId]/assignments/route.ts");
for (const body of [{ courseId: 0, assignedUserId: userId }, { courseId: 1, assignedUserId: "invalid" }]) {
  before = operations.length;
  assert.equal((await assignments.POST(request("POST", undefined, body), context)).status, 400);
  assert.equal(operations.length, before);
}
assert.equal((await assignments.POST(request("POST", undefined, { courseId: 1, assignedUserId: otherId }), context)).status, 403, "database permission denial remains a forbidden response");
actor = { id: userId, role: "companyAdmin" };
assert.equal((await assignments.POST(request("POST", undefined, { courseId: 1, assignedUserId: otherId }), context)).status, 201);

const contact = handlers.get("app/api/inquiries/route.ts");
assert.equal((await contact.POST(request("POST", undefined, { kind: "contact", name: "Example", email: "test@example.invalid", subject: "Course help", message: "Please help me access my course materials." }))).status, 201);
const newsletter = handlers.get("app/api/newsletter/subscribe/route.ts");
const newsletterBody = { email: "test@example.invalid" };
const accepted = await newsletter.POST(request("POST", undefined, newsletterBody));
assert.equal(accepted.status, 202);
const acceptedMessage = await accepted.json();
intakeError = { code: "23505" };
const duplicate = await newsletter.POST(request("POST", undefined, newsletterBody));
assert.equal(duplicate.status, accepted.status, "newsletter duplicate does not disclose membership through status");
assert.deepEqual(await duplicate.json(), acceptedMessage, "newsletter duplicate has the same generic response");
intakeError = { code: "PT429" };
for (const [route, body] of [[newsletter, newsletterBody], [contact, { kind: "contact", name: "Example", email: "test@example.invalid", subject: "Course help", message: "Please help me access my course materials." }]]) {
  const limited = await route.POST(request("POST", undefined, body));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "3600");
  assert.equal(limited.headers.get("cache-control"), "no-store");
}
intakeError = null;

actor = null;
for (const [path, method] of [["app/api/learning/notifications/route.ts", "PATCH"], ["app/api/learning/support/route.ts", "POST"], ["app/api/learning/email/preferences/route.ts", "POST"], ["app/api/auth/login-activity/route.ts", "POST"], ["app/api/instructor/payout-profile/route.ts", "POST"], ["app/api/admin/provider-verifications/[organizationId]/review/route.ts", "POST"], ["app/api/admin/instructor-applications/[userId]/review/route.ts", "POST"], ["app/api/admin/payments/refund/route.ts", "POST"], ["app/api/admin/payments/recover/route.ts", "POST"], ["app/api/admin/payments/refund/recover/route.ts", "POST"], ["app/api/admin/payments/dispute/recover/route.ts", "POST"], ...Array.from(payoutRoutes, path => [path, "POST"])]) {
  const signedOut = request(method);
  Object.defineProperty(signedOut, "body", { get() { throw new Error("must not parse before authentication"); } });
  assert.equal((await handlers.get(path)[method](signedOut, context)).status, 401, `${path}: signed-out requests are denied before parsing`);
}
for (const [path, params] of [["app/api/admin/provider-verifications/[organizationId]/review/route.ts", { organizationId: "1" }], ["app/api/admin/instructor-applications/[userId]/review/route.ts", { userId: otherId }]]) {
  actor = { id: userId, role: "learner" };
  const unauthorized = request("POST");
  Object.defineProperty(unauthorized, "body", { get() { throw new Error("must not parse a non-admin review body"); } });
  assert.equal((await handlers.get(path).POST(unauthorized, { params: Promise.resolve(params) })).status, 403, `${path}: deny a non-admin before reading the review body`);
}
for (const path of ["app/api/admin/payments/refund/route.ts", "app/api/admin/payments/recover/route.ts", "app/api/admin/payments/refund/recover/route.ts", "app/api/admin/payments/dispute/recover/route.ts"]) {
  actor = { id: userId, role: "learner" };
  const unauthorized = request("POST");
  Object.defineProperty(unauthorized, "body", { get() { throw new Error("must not parse a non-admin payment operation body"); } });
  assert.equal((await handlers.get(path).POST(unauthorized, context)).status, 403, `${path}: deny a non-admin before reading the payment body`);
}
for (const path of payoutRoutes) {
  actor = { id: userId, role: "learner" };
  const unauthorized = request("POST");
  Object.defineProperty(unauthorized, "body", { get() { throw new Error("must not parse a non-admin payout body"); } });
  assert.equal((await handlers.get(path).POST(unauthorized, context)).status, 403, `${path}: deny a non-admin before reading the payout body`);
}
// Session ownership remains authoritative, even when callers submit another
// user's ID or request an approved/admin role in otherwise valid form JSON.
const applicationBody = { country: "NG", phone: "123456789", headline: "Course instructor", expertise: ["Software"], yearsExperience: 5, teachingExperience: "Teaching experience", bio: "Instructor biography", motivation: "Help learners build skills", portfolioUrl: "https://example.invalid/portfolio", userId: otherId, approval_status: "approved", role: "admin" };
const creationCases = [
  ["app/api/instructor/application/route.ts", applicationBody, "submit_own_instructor_application", 401],
  ["app/api/instructor/organizations/route.ts", {name:"Example Academy",slug:"example-academy",ownerId:otherId,role:"admin"}, "create_own_learning_provider_organization", 403],
  ["app/api/company/workspaces/route.ts", {name:"Example Team",slug:"example-team",ownerId:otherId,role:"admin"}, "create_own_learning_company_workspace", 401],
];
for (const [path, payload, rpc, deniedStatus] of creationCases) {
  const handler = handlers.get(path);
  actor = null;
  const unauthenticated = request("POST");
  Object.defineProperty(unauthenticated, "body", {get(){throw new Error("must not parse before authentication");}});
  before = operations.length;
  assert.equal((await handler.POST(unauthenticated)).status,401);
  assert.equal(operations.length,before);
  actor = {id:userId,role:"learner"};
  workspaceError = {code:"42501"};
  const alertsBefore = scheduledAlerts;
  assert.equal((await handler.POST(request("POST",undefined,payload))).status,deniedStatus);
  assert.equal(scheduledAlerts,alertsBefore,"denied submissions cannot schedule alerts");
  workspaceError = null;
  before = operations.length;
  assert.equal((await handler.POST(request("POST",undefined,payload))).status,201);
  assert.equal(operations.length,before+1);
  assert.equal(operations[before].rpc,rpc);
  assert.ok(!JSON.stringify(operations[before].args).includes(otherId));
  assert.ok(!("role" in operations[before].args) && !("approval_status" in operations[before].args));
}
// Maximum form-length Unicode is accepted even when JSON escapes every character.
const maximumApplication = {...applicationBody,country:"界".repeat(100),phone:"1".repeat(32),headline:"界".repeat(160),teachingExperience:"界".repeat(1500),bio:"界".repeat(2000),motivation:"界".repeat(1500),expertise:Array.from({length:12},(_,i)=>`Topic ${i}`)};
const escaped = JSON.stringify(maximumApplication).replace(/界/g,"\\u754c");
assert.equal((await handlers.get(creationCases[0][0]).POST(new Request(hosts[0]+"/api/local-fixture",{method:"POST",headers:{Origin:hosts[0],"Content-Type":"application/json"},body:escaped}))).status,201);
for (const [path] of creationCases.slice(1)) {
  const escapedName=JSON.stringify({name:"界".repeat(160),slug:"a".repeat(100)}).replace(/界/g,"\\u754c");
  assert.equal((await handlers.get(path).POST(new Request(hosts[0]+"/api/local-fixture",{method:"POST",headers:{Origin:hosts[0],"Content-Type":"application/json"},body:escapedName}))).status,201);
}
// Learning's Cloudflare forwarder reaches the production Worker URL while
// preserving the canonical browser Origin. Accept that exact trusted pairing.
actor = {id:userId,role:"learner"};
before = operations.length;
const forwardedApplicationRequest = new Request("https://growvelt-learning-production.late-smoke-33c0.workers.dev/api/instructor/application", {method:"POST",headers:{Origin:"https://www.growvelt.com","sec-fetch-site":"same-origin","Content-Type":"application/json"},body:JSON.stringify(applicationBody)});
const savedApplication = await handlers.get(creationCases[0][0]).POST(forwardedApplicationRequest);
assert.equal(savedApplication.status,201);
assert.match(savedApplication.headers.get("cache-control"), /no-store/, "submission receipts must never be cached");
assert.equal(operations.length,before+1,"the trusted Learning forwarder reaches the application RPC");
assert.equal(operations[before].rpc,"submit_own_instructor_application");
const providerMediaPath = "app/api/instructor/organizations/[organizationId]/profile/media/route.ts";
actor = {id:userId,role:"instructor"};
before = operations.length;
const profileRoute = handlers.get("app/api/instructor/organizations/[organizationId]/profile/route.ts");
for (const [origin, site, expected] of [
  ["https://growvelt.com", "same-origin", 201],
  ["https://www.growvelt.com", "same-origin", 201],
  ["https://jobs.growvelt.com", "same-site", 403],
  ["https://growvelt.com", "cross-site", 403],
  ["https://example.invalid", "same-origin", 403],
]) {
  const start = operations.length;
  const request = new Request(workerOrigin + "/api/instructor/organizations/1/profile", {
    method: "POST", headers: { Origin: origin, "sec-fetch-site": site, "Content-Type": "application/json" },
    body: JSON.stringify({ headline: "Example Academy", description: "A".repeat(1945),
      contactEmail: "test@example.invalid", websiteUrl: "https://www.growvelt.com/" }),
  });
  const response = await profileRoute.POST(request, {params: Promise.resolve({organizationId: "1"})});
  assert.equal(response.status, expected, "provider profile via " + origin + " " + site);
  assert.equal(operations.length, start + Number(expected === 201));
  if (expected === 201) {
    assert.equal(operations[start].rpc, "update_own_learning_provider_organization_profile");
    assert.equal(operations[start].args.p_website_url, "https://www.growvelt.com/");
  }
}
before = operations.length;
const forwardedProviderMediaRequest = new Request("https://growvelt-learning-production.late-smoke-33c0.workers.dev/api/instructor/organizations/1/profile/media", {method:"POST",headers:{Origin:"https://growvelt.com","sec-fetch-site":"same-origin","Content-Type":"application/json"},body:JSON.stringify({kind:"cover",storagePath:"1/covers/00000000-0000-4000-8000-000000000004.webp"})});
assert.equal((await handlers.get(providerMediaPath).POST(forwardedProviderMediaRequest,{params:Promise.resolve({organizationId:"1"})})).status,201);
assert.equal(operations.length,before+1,"the trusted Learning forwarder reaches the organization media RPC");
assert.equal(operations[before].rpc,"update_own_learning_provider_organization_profile_media");
assert.equal(operations[before].args.p_organization_id,1);
assert.equal(operations[before].args.p_media_kind,"cover");
assert.equal(operations[before].args.p_storage_path,"1/covers/00000000-0000-4000-8000-000000000004.webp");
before = operations.length;
const crossSiteApplicationRequest = new Request("https://growvelt-learning-production.late-smoke-33c0.workers.dev/api/instructor/application", {method:"POST",headers:{Origin:"https://jobs.growvelt.com","sec-fetch-site":"same-site","Content-Type":"application/json"},body:JSON.stringify(applicationBody)});
assert.equal((await handlers.get(creationCases[0][0]).POST(crossSiteApplicationRequest)).status,403);
assert.equal(operations.length,before,"sibling Careers origin cannot submit an Instructor application");
const crossSiteProviderMediaRequest = new Request("https://growvelt-learning-production.late-smoke-33c0.workers.dev/api/instructor/organizations/1/profile/media", {method:"POST",headers:{Origin:"https://jobs.growvelt.com","sec-fetch-site":"same-site","Content-Type":"application/json"},body:JSON.stringify({kind:"cover",storagePath:"1/covers/00000000-0000-4000-8000-000000000004.webp"})});
assert.equal((await handlers.get(providerMediaPath).POST(crossSiteProviderMediaRequest,{params:Promise.resolve({organizationId:"1"})})).status,403);
assert.equal(operations.length,before,"the trusted Learning route rejects sibling Careers media writes");
actor = null;
const ownApplication = handlers.get("app/api/instructor/application/route.ts");
const adminBeforeApplication = adminCalls;
assert.equal((await ownApplication.GET()).status,401);
assert.equal(adminCalls,adminBeforeApplication);
actor = {id:userId,role:"learner"};
before = operations.length;
assert.equal((await ownApplication.GET()).status,200);
assert.deepEqual(operations[before].filters,[["user_id",userId]],"privileged application lookup is bound to verified session");
actor = null;
const courseAlerts = handlers.get("app/api/instructor/courses/[courseId]/notify-submission/route.ts");
for (const item of managementCases) {
  const handler = handlers.get(item.path);
  actor = null;
  const denied = request("POST");
  Object.defineProperty(denied,"body",{get(){throw new Error("must authenticate before reading management body");}});
  before = operations.length;
  assert.equal((await handler.POST(denied,context)).status,401);
  assert.equal(operations.length,before);
  actor = {id:userId,role:"learner"};
  workspaceError = {code:"42501"};
  const beforePrivileged = adminCalls;
  assert.equal((await handler.POST(request("POST",undefined,item.payload),context)).status,403);
  assert.equal(adminCalls,beforePrivileged,"permission denial must not load email context with privileged access");
  workspaceError = null;
  before = operations.length;
  assert.equal((await handler.POST(request("POST",undefined,{...item.payload,userId:noticeId,ownerId:noticeId}),context)).status,item.status);
  assert.equal(operations[before].rpc,item.rpc);
  assert.ok(!JSON.stringify(operations[before].args).includes(noticeId),"caller cannot override session owner");
  before = operations.length;
  assert.equal((await handler.POST(request("POST",undefined,item.payload),{params:Promise.resolve({organizationId:"0",workspaceId:"0",memberId:otherId})})).status,400);
  assert.equal(operations.length,before);
}
for (const [index,payload] of [[0,{headline:"界".repeat(160),description:"界".repeat(2400),contactEmail:"test@example.invalid",websiteUrl:"x".repeat(400),linkedinUrl:"x".repeat(400),instagramUrl:"x".repeat(400)}],[1,{reason:"界".repeat(500)}]]) {
  const item=managementCases[index];
  const raw=JSON.stringify(payload).replace(/界/g,"\\u754c");
  assert.equal((await handlers.get(item.path).POST(new Request(hosts[0]+"/api/local-fixture",{method:"POST",headers:{Origin:hosts[0],"Content-Type":"application/json"},body:raw}),context)).status,item.status);
}
actor = null;
const courseContext = {params:Promise.resolve({courseId:"1"})};
for (const item of invitationActions) {
  const handler=handlers.get(item.path);
  actor=null;
  before=operations.length;
  assert.equal((await handler.POST(request("POST"),context)).status,401);
  assert.equal(operations.length,before);
  actor={id:userId,role:"learner"};
  workspaceError={code:"42501"};
  const privilegedBefore=adminCalls;
  assert.equal((await handler.POST(request("POST"),context)).status,item.denied);
  assert.equal(adminCalls,privilegedBefore,"denied invitation action cannot fetch privileged notification context");
  workspaceError=null;
  before=operations.length;
  const actionRequest=request("POST",undefined,{userId:noticeId,invitationId:99,workspaceId:99,role:"owner",response:"accepted"});
  Object.defineProperty(actionRequest,"body",{get(){throw new Error("bodyless invitation action must not read caller JSON");}});
  assert.equal((await handler.POST(actionRequest,context)).status,200);
  assert.equal(operations[before].rpc,item.rpc);
  assert.deepEqual(JSON.parse(JSON.stringify(operations[before].args)),item.args,"route params and fixed response are authoritative");
  if(item.rpc==="accept_own_learning_provider_organization_invitation") {
    assert.deepEqual(operations[before+1].filters,[["id",1],["invited_user_id",userId]],"acceptance email context is scoped to verified invitee");
  }
  for(const key of ["workspaceId","organizationId","invitationId","memberId"].filter(key=>item.path.includes(`[${key}]`))) {
    for(const invalid of key==="memberId"?["-".repeat(36),"a".repeat(36),"invalid"]:["0","-1","1.5","NaN","9007199254740992"]) {
      const params={...(await context.params),[key]:invalid};
      const snapshot=[clientCalls,adminCalls,operations.length];
      assert.equal((await handler.POST(request("POST"),{params:Promise.resolve(params)})).status,400,`${item.path}: reject ${key}=${invalid}`);
      assert.deepEqual([clientCalls,adminCalls,operations.length],snapshot);
    }
  }
}
actor=null;
const beforeAlerts = scheduledAlerts;
assert.equal((await courseAlerts.POST(request("POST"), courseContext)).status,401);
assert.equal((await courseAlerts.POST(request("POST"),{params:Promise.resolve({courseId:"NaN"})})).status,400);
actor={id:userId,role:"instructor"};
assert.equal((await courseAlerts.POST(request("POST"),courseContext)).status,404);
assert.equal(scheduledAlerts,beforeAlerts);
pendingCourse={id:1};before=operations.length;
assert.equal((await courseAlerts.POST(request("POST"),courseContext)).status,202);
assert.equal(scheduledAlerts,beforeAlerts+1);
assert.deepEqual(operations[before].filters,[["id",1],["instructor_id",userId],["status","pending_review"]]);
assert.ok(!operations[before].update&&!operations[before].insert,"notification scheduling cannot submit/approve a course");
const alertCron=load("app/api/internal/admin-submission-alerts/route.ts");
for(const authorization of [null,"Bearer wrong","Bearer local-cron-secret-extra"]){
  assert.equal((await alertCron.GET(new Request(hosts[0]+"/api/internal/admin-submission-alerts",{headers:authorization?{authorization}:{}}))).status,401);
}
assert.equal(alertDrains,0);
assert.equal((await alertCron.GET(new Request(hosts[0]+"/api/internal/admin-submission-alerts",{headers:{authorization:"Bearer local-cron-secret"}}))).status,200);
assert.equal(alertDrains,1);
assert.equal(providerCalls.length, 0, "no email, CAPTCHA, activity, or payment provider was called");
const webhookByteLimit = 262144;
const exactWebhookPayload = `{"padding":"${"x".repeat(webhookByteLimit - 14)}"}`;
assert.equal(new TextEncoder().encode(exactWebhookPayload).byteLength, webhookByteLimit);
let webhookResult = await paystackWebhook.POST(new Request(hosts[0] + "/api/payments/paystack/webhook", {
  method: "POST",
  headers: { "Content-Type": "application/json", "Content-Length": String(webhookByteLimit), "x-paystack-signature": "fixture-signature" },
  body: exactWebhookPayload,
}));
assert.equal(webhookResult.status, 204, "the exact 256 KiB webhook boundary is accepted");
assert.deepEqual(webhookSignatures.at(-1), { rawBody: exactWebhookPayload, signature: "fixture-signature", secret: "synthetic-secret" }, "signature verification receives the complete original UTF-8 body text");

const beforeOversizedSignature = webhookSignatures.length;
let oversizedStreamCanceled = false;
const oversizedWebhookStream = new ReadableStream({
  start(controller) {
    controller.enqueue(new TextEncoder().encode("x".repeat(webhookByteLimit / 2)));
    controller.enqueue(new TextEncoder().encode("x".repeat(webhookByteLimit / 2 + 1)));
  },
  cancel() { oversizedStreamCanceled = true; },
});
webhookResult = await paystackWebhook.POST(new Request(hosts[0] + "/api/payments/paystack/webhook", {
  method: "POST",
  headers: { "Content-Type": "application/json", "Content-Length": "1", "x-paystack-signature": "fixture-signature" },
  body: oversizedWebhookStream,
  duplex: "half",
}));
await new Promise(resolve => setImmediate(resolve));
assert.equal(webhookResult.status, 413, "streamed body beyond 256 KiB is rejected even when Content-Length is forged low");
assert.match(webhookResult.headers.get("cache-control"), /no-store/);
assert.equal(oversizedStreamCanceled, true, "oversized webhook stream is canceled immediately");
assert.equal(webhookSignatures.length, beforeOversizedSignature, "oversized body is rejected before signature or webhook processing");

let unreadStreamCanceled = false;
const declaredOversizedStream = new ReadableStream({
  start(controller) { controller.enqueue(new TextEncoder().encode("{}")); },
  cancel() { unreadStreamCanceled = true; },
});
webhookResult = await paystackWebhook.POST(new Request(hosts[0] + "/api/payments/paystack/webhook", {
  method: "POST",
  headers: { "Content-Type": "application/json", "Content-Length": String(webhookByteLimit + 1), "x-paystack-signature": "fixture-signature" },
  body: declaredOversizedStream,
  duplex: "half",
}));
await new Promise(resolve => setImmediate(resolve));
assert.equal(webhookResult.status, 413, "oversized declared length is rejected before stream consumption");
assert.equal(unreadStreamCanceled, true);
assert.equal(webhookSignatures.length, beforeOversizedSignature);
console.log("PASS mutation boundaries plus admin-alert scheduling: origin/auth/ownership gates, bounded JSON, role checks, cron-secret denial, exact scheduling and no course mutation. All providers mocked.");
