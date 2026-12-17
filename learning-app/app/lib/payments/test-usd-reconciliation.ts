import "server-only";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { verifyPaystackTransaction } from "./paystack";

export async function ownTestUsdOrder(reference: string, learner: string) {
  if (process.env.PAYMENTS_TEST_USD_PREVIEW !== "true" || process.env.PAYMENTS_TEST_USD_CHECKOUT !== "true") return null;
  const { data, error } = await createAdminClient().from("learning_test_usd_orders")
    .select("course_id,usd_cents,learning_test_usd_captures(paid_at,transaction_id)")
    .eq("learner_id", learner).eq("reference", reference).maybeSingle();
  if (error || !data) return null;
  const captures = data.learning_test_usd_captures;
  const receipt = Array.isArray(captures) ? captures[0] : captures;
  const reconciliation = receipt ? await createAdminClient().from("learning_test_usd_reconciliation")
    .select("status").eq("reference", reference).maybeSingle() : null;
  return { course: data.course_id, cents: Number(data.usd_cents), receipt, status: reconciliation?.data?.status };
}

// Only for the isolated sandbox. Never trust an amount or status from the browser.
export async function reconcileTestUsdOrder(reference: string) {
  if (process.env.PAYMENTS_TEST_USD_PREVIEW !== "true") throw new Error("USD testing disabled.");
  const admin = createAdminClient();
  const { data: order, error } = await admin.from("learning_test_usd_orders")
    .select("usd_cents").eq("reference", reference).single();
  if (error || !order) throw new Error("Unknown USD test order.");
  const payment = await verifyPaystackTransaction(reference, "test", "USD");
  if (payment.status !== "success" || !payment.paidAt || payment.requestedAmountMinor !== payment.amountMinor || payment.amountMinor !== Number(order.usd_cents)) {
    throw new Error("USD test payment is unconfirmed.");
  }
  const result = await admin.rpc("capture_learning_test_usd_order", {
    p_reference: reference, p_transaction: payment.transactionId, p_currency: payment.currency,
    p_domain: payment.domain, p_status: payment.status, p_cents: payment.amountMinor, p_paid_at: payment.paidAt,
  });
  if (result.error || typeof result.data !== "boolean") throw new Error("USD test capture rejected.");
  return result.data ? "captured" : "already_captured";
}
