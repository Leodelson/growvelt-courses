const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const deliveries = new Map();
const sent = [];
const orders = [{ id: 5, learner_id: "learner", course_title_snapshot: "Web Design", status: "paid", order_reference: "GL-course" }];
const invoices = [
  { id: "initial", subscription_id: "subscription", payment_domain: "live", provider_transaction_id: "20", plan_name_snapshot: "Web Design Monthly", status: "paid", paid_through: "2027-01-07T12:00:00Z" },
  { id: "renewal", subscription_id: "subscription", payment_domain: "live", provider_transaction_id: "21", plan_name_snapshot: "Web Design Monthly", status: "paid", paid_through: "2027-02-07T12:00:00Z" },
];

const admin = {
  from(table) {
    const rows = {
      learning_orders: orders,
      learning_subscription_invoices: invoices,
      learning_subscriptions: [{ id: "subscription", payment_domain: "live", learner_id: "learner" }],
      profiles: [{ id: "learner", email: "learner@example.invalid", full_name: "Ada Example" }],
      learning_payment_notifications: [...deliveries.values()],
    }[table];
    let filter = () => true;
    let update;
    return {
      select() { return this; },
      eq(key, value) {
        const previous = filter;
        filter = (row) => previous(row) && row[key] === value;
        return this;
      },
      neq(key, value) {
        const previous = filter;
        filter = (row) => previous(row) && row[key] !== value;
        return this;
      },
      maybeSingle() { return { data: rows.find(filter) ?? null, error: null }; },
      single() { return this.maybeSingle(); },
      upsert(row, options) {
        assert.equal(options.ignoreDuplicates, true);
        if (!deliveries.has(row.idempotency_key)) deliveries.set(row.idempotency_key, { ...row, id: deliveries.size + 1 });
        return { error: null };
      },
      update(values) { update = values; return this; },
      then(resolve) {
        for (const row of rows.filter(filter)) Object.assign(row, update);
        resolve({ error: null });
      },
    };
  },
};

const load = (file, imports, globals = {}) => {
  const exports = {};
  const source = fs.readFileSync(path.resolve(__dirname, file), "utf8");
  const compiled = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 });
  vm.runInNewContext(compiled, { exports, require: (id) => {
    assert.ok(Object.hasOwn(imports, id), `Unexpected import ${id}`);
    return imports[id];
  }, ...globals });
  return exports;
};
const origin = "https://www.growvelt.com";
const template = load("../app/lib/email/growvelt-email-template.ts", {
  "server-only": {},
  "../site-urls.mjs": { learningAbsoluteUrl: (path) => origin + path },
  "./email-rich": {},
  "./email-markdown": {},
  "./email-dark-compatibility": { prepareMobileDarkEmailHtml: (html) => html },
});
const receipts = load("../app/lib/email/payment-notifications.ts", {
  "server-only": {},
  "@/app/lib/site-urls.mjs": { getLearningOrigin: () => origin },
  "@/app/lib/supabase/admin": { createAdminClient: () => admin },
  "@/app/lib/email/growvelt-email-template": template,
}, {
  AbortSignal,
  console,
  process: { env: { RESEND_API_KEY: "fixture-only" } },
  fetch: async (_url, request) => {
    sent.push({ key: request.headers["Idempotency-Key"], ...JSON.parse(request.body) });
    return { ok: true, json: async () => ({ id: "fixture-message" }) };
  },
});

async function main() {
  const course = { status: "success", domain: "live", reference: "GL-course", transactionId: "10", amountMinor: 10000, currency: "NGN", paidAt: "2026-12-07T12:00:00Z" };
  assert.equal(await receipts.sendCoursePaymentReceipt(course, "different-learner"), true);
  assert.equal(await receipts.sendCoursePaymentReceipt({ ...course, domain: "test" }), true);
  assert.equal(await receipts.sendCoursePaymentReceipt({ ...course, status: "pending" }), true);
  assert.equal(sent.length, 0);
  assert.equal(await receipts.sendCoursePaymentReceipt(course, "learner"), true);
  assert.equal(await receipts.sendCoursePaymentReceipt(course), true);

  const initial = { ...course, reference: "GS-initial", transactionId: "20" };
  assert.equal(await receipts.sendSubscriptionPaymentReceipt(initial, "subscription", "initial"), true);
  assert.equal(await receipts.sendSubscriptionPaymentReceipt(initial, "subscription"), true);
  assert.equal(await receipts.sendSubscriptionPaymentReceipt({ ...initial, reference: "renewal-reference", transactionId: "21" }, "subscription"), true);
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent.map(({ key }) => key)).size, 3);
  assert.match(sent[0].html, /name="viewport"/);
  assert.match(sent[0].html, /Web Design/);
  assert.match(sent[0].text, /Payment reference: GL-course/);
  assert.match(sent[1].html, /Paid through/);
  assert.match(sent[1].html, /\/dashboard\/subscriptions/);
  assert.match(sent[1].html, /Hello Ada,/);
  assert.match(sent[1].text, /Hello Ada,/);
  assert.match(sent[1].html, />My subscriptions<\/a>/);
  assert.match(sent[2].text, /Payment reference: renewal-reference/);
  assert.ok(sent.every((message) => !message.attachments && message.to[0] === "learner@example.invalid"));
  console.log("PASS course, first subscription and renewal receipts with duplicate and unrelated payment checks");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
