import assert from "node:assert/strict";
import { getUsdReferenceRate } from "../app/lib/payments/usd-reference-rate.ts";
import { quoteCoursePrice } from "../app/lib/payments/currency-quote.ts";
import { parsePaystackVerifiedTransaction } from "../app/lib/payments/paystack-core.ts";

const now = Date.parse("2026-12-17T12:00:00Z");
const observation = { date: "2026-12-17", base: "USD", quote: "NGN", rate: 1394.54 };
const read = (rows, time = now) => getUsdReferenceRate(async () => Response.json(rows), () => time);
const current = await read([observation]);
assert.equal(current.expiresAt, "2026-12-17T12:15:00.000Z");
assert.equal(quoteCoursePrice(1500000, "USD", current, now)?.amountMinor, 1076);
assert.equal(quoteCoursePrice(1500000, "USD", current, now + 900000), null);
const cutoff = Date.parse("2026-12-21T00:00:00Z");
assert.equal(Date.parse((await read([observation], cutoff - 1000)).expiresAt), cutoff);
assert.equal(await read([observation], cutoff), null);
for (const bad of [{date:"2026-12-18"}, {date:"2026-11-31"}, {base:"EUR"}, {quote:"GBP"}, {rate:0}, {rate:"1500"}]) {
  assert.equal(await read([{ ...observation, ...bad }]), null);
}
for (const rows of [null, [], [observation, observation]]) assert.equal(await read(rows), null);
assert.equal(await getUsdReferenceRate(async () => new Response(null, {status:503})), null);
assert.equal(await getUsdReferenceRate(async () => { throw new Error("offline"); }), null);
const rate = {
  ngnPerUsd: "1500.00",
  observedAt: "2026-12-17T11:00:00Z",
  expiresAt: "2026-12-17T13:00:00Z",
};

assert.equal(quoteCoursePrice(1500000, "USD", rate, now)?.amountMinor, 1000);
assert.equal(quoteCoursePrice(299999, "USD", rate, now)?.amountMinor, 200);
assert.equal(quoteCoursePrice(150000, "USD", rate, now), null);
assert.equal(quoteCoursePrice(1500000, "NGN", null, now)?.amountMinor, 1500000);
assert.equal(quoteCoursePrice(1500000, "USD", rate, Date.parse(rate.expiresAt)), null);
assert.equal(quoteCoursePrice(1500000, "USD", { ...rate, ngnPerUsd: "0" }, now), null);
assert.equal(quoteCoursePrice(1500000, "USD", null, now), null);

const reference = "GL-" + "A".repeat(32);
const payment = {
  id: 1,
  reference,
  domain: "test",
  status: "success",
  currency: "USD",
  amount: 1000,
  requested_amount: 1000,
  fees: 0,
};

const verified = parsePaystackVerifiedTransaction(payment, reference, "test", "USD");
assert.equal(verified.ok, true);
assert.equal(verified.transaction.currency, "USD");
assert.equal(verified.transaction.amountMinor, 1000);
assert.deepEqual(parsePaystackVerifiedTransaction(payment, reference, "test"), {
  ok: false,
  reason: "success_currency_mismatch",
});
assert.deepEqual(parsePaystackVerifiedTransaction({ ...payment, currency: "NGN" }, reference, "test", "USD"), {
  ok: false,
  reason: "success_currency_mismatch",
});
assert.equal(parsePaystackVerifiedTransaction({ ...payment, amount: 1040, fees: 40 }, reference, "test", "USD").ok, true);
assert.equal(parsePaystackVerifiedTransaction({ ...payment, amount: 1040, fees: 30 }, reference, "test", "USD").ok, false);

console.log("PASS USD pricing, expiry, minimums and Paystack currency validation");
