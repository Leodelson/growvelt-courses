import { getLearningOrigin } from "@/app/lib/site-urls.mjs";
import "server-only";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { renderGrowveltEmail } from "@/app/lib/email/growvelt-email-template";

type NoticeType = "payment_access_ready" | "payment_receipt" | "payment_attention" | "refund_requested" | "refund_processed" | "refund_attention" | "access_revoked" | "operator_dispute" | "operator_reconciliation";
type NoticeInput = { key: string; type: NoticeType; recipient: string; subject: string; heading: string; message: string; orderId?: number; caseId?: number; greeting?: string; details?: { label: string; value: string }[]; action?: { label: string; href: string; hideArrow?: boolean } };

export async function sendPaymentNotification(input: NoticeInput) {
 try {
  const admin = createAdminClient();
  const { data: existing } = await admin.from("learning_payment_notifications").select("id,delivery_status").eq("idempotency_key", input.key).maybeSingle();
  if (existing?.delivery_status === "sent") return true;
  const { error } = await admin.from("learning_payment_notifications").upsert({
    idempotency_key: input.key, notification_type: input.type, order_id: input.orderId ?? null,
    payment_case_id: input.caseId ?? null, recipient_email: input.recipient.toLowerCase(), delivery_status: "pending",
  }, { onConflict: "idempotency_key", ignoreDuplicates: true });
  if (error) { console.error("payment.notification_claim_failed", { type: input.type }); return false; }
  const { data: delivery, error: lookupError } = await admin.from("learning_payment_notifications").select("id,delivery_status").eq("idempotency_key", input.key).single();
  if (lookupError || !delivery) return false;
  if (delivery.delivery_status === "sent") return true;
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    await admin.from("learning_payment_notifications").update({ delivery_status: "failed", last_error: "Email delivery is not configured", last_attempted_at: new Date().toISOString() }).eq("id", delivery.id).neq("delivery_status", "sent");
    return false;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": input.key },
      body: JSON.stringify({ from: "Growvelt <no-reply@growvelt.com>", to: [input.recipient], reply_to: input.type.startsWith("refund_") ? "refund@growvelt.com" : "support@growvelt.com", subject: input.subject,
        html: renderGrowveltEmail({ baseUrl: getLearningOrigin(), greeting: input.greeting ?? "there", title: input.heading, paragraphs: [input.message], details: input.details, primaryAction: input.action, reason: "You received this email because of activity on your Growvelt account." }),
        ...(input.details ? { text: [`Hello ${input.greeting ?? "there"},`, input.heading, input.message, ...input.details.map(({ label, value }) => `${label}: ${value}`), input.action?.href, "Need help? support@growvelt.com"].filter(Boolean).join("\n\n") } : {}),
      }), signal: AbortSignal.timeout(15000),
    });
    const body = await response.json().catch(() => null) as { id?: string } | null;
    if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
    const { error: saveError } = await admin.from("learning_payment_notifications").update({ delivery_status: "sent", provider_message_id: body?.id ?? null, attempt_count: 1, last_error: null, last_attempted_at: new Date().toISOString(), sent_at: new Date().toISOString() }).eq("id", delivery.id);
    return !saveError;
  } catch (notificationError) {
    await admin.from("learning_payment_notifications").update({ delivery_status: "failed", attempt_count: 1, last_error: notificationError instanceof Error ? notificationError.message.slice(0,1000) : "Email delivery failed", last_attempted_at: new Date().toISOString() }).eq("id", delivery.id).neq("delivery_status", "sent");
    console.error("payment.notification_delivery_failed", { type: input.type, deliveryId: delivery.id });
  }
 } catch (notificationError) {
   console.error("payment.notification_unavailable", { type: input.type, message: notificationError instanceof Error ? notificationError.message : "Notification unavailable" });
 }
  return false;
}

export async function getOrderNotificationContext(reference: string) {
  try {
    const admin = createAdminClient();
    const { data: order } = await admin.from("learning_orders").select("id,learner_id,course_title_snapshot").eq("order_reference", reference).maybeSingle();
    if (!order?.learner_id) return null;
    const { data: profile } = await admin.from("profiles").select("email").eq("id", order.learner_id).maybeSingle();
    return profile?.email ? { orderId: Number(order.id), email: profile.email, courseTitle: order.course_title_snapshot } : null;
  } catch { console.error("payment.notification_context_unavailable", { reference }); return null; }
}

export function paymentOperationsRecipient() { return process.env.PAYMENTS_OPERATIONS_EMAIL?.trim() || "support@growvelt.com"; }

type VerifiedReceiptPayment = {
  status: string;
  domain: string;
  reference: string;
  transactionId: string;
  amountMinor: number;
  currency: string;
  paidAt: string | null;
};

const receiptDate = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" });

async function sendReceipt(payment: VerifiedReceiptPayment, input: {
  learnerId: string;
  title: string;
  orderId?: number;
  paidThrough?: string;
}) {
  const admin = createAdminClient();
  const { data: profile, error } = await admin.from("profiles").select("email,full_name").eq("id", input.learnerId).maybeSingle();
  if (error || !profile?.email || !payment.paidAt || !Number.isFinite(Date.parse(payment.paidAt))) return false;
  const isSubscription = input.orderId === undefined;
  const amount = new Intl.NumberFormat("en-NG", { style: "currency", currency: payment.currency }).format(payment.amountMinor / 100);
  const details = [
    { label: isSubscription ? "Subscription plan" : "Course", value: input.title },
    { label: "Amount paid", value: amount },
    { label: "Payment reference", value: payment.reference },
    { label: "Payment date", value: receiptDate.format(new Date(payment.paidAt)) },
  ];
  if (input.paidThrough) details.push({ label: "Paid through", value: receiptDate.format(new Date(input.paidThrough)) });
  const origin = getLearningOrigin();
  return sendPaymentNotification({
    key: `learning-payment-receipt:live:${payment.transactionId}`,
    type: "payment_receipt",
    recipient: profile.email,
    greeting: profile.full_name?.trim().split(/\s+/)[0] || "Growvelt learner",
    subject: isSubscription ? "Your Growvelt subscription receipt" : "Your Growvelt course purchase receipt",
    heading: "Payment successful",
    message: `We received your payment of ${amount} for ${input.title}.`,
    orderId: input.orderId,
    details,
    action: isSubscription
      ? { label: "My subscriptions", href: `${origin}/dashboard/subscriptions`, hideArrow: true }
      : { label: "My Courses", href: `${origin}/dashboard/my-learning` },
  });
}

export async function sendCoursePaymentReceipt(payment: VerifiedReceiptPayment, learnerId?: string) {
  if (payment.domain !== "live" || payment.status !== "success") return true;
  try {
    let query = createAdminClient().from("learning_orders")
      .select("id,learner_id,course_title_snapshot,status")
      .eq("order_reference", payment.reference);
    if (learnerId) query = query.eq("learner_id", learnerId);
    const { data: order, error } = await query.maybeSingle();
    if (error) return false;
    if (order?.status !== "paid" || !order.learner_id) return true;
    return await sendReceipt(payment, { learnerId: order.learner_id, title: order.course_title_snapshot, orderId: Number(order.id) });
  } catch {
    console.error("payment.course_receipt_unavailable", { reference: payment.reference });
    return false;
  }
}

export async function sendSubscriptionPaymentReceipt(payment: VerifiedReceiptPayment, subscriptionId: string, invoiceId?: string | null) {
  if (payment.domain !== "live" || payment.status !== "success") return true;
  try {
    const admin = createAdminClient();
    let query = admin.from("learning_subscription_invoices")
      .select("plan_name_snapshot,paid_through,status")
      .eq("subscription_id", subscriptionId)
      .eq("payment_domain", "live")
      .eq("provider_transaction_id", payment.transactionId);
    if (invoiceId) query = query.eq("id", invoiceId);
    const { data: invoice, error } = await query.maybeSingle();
    if (error || !invoice) return false;
    if (invoice.status !== "paid") return true;
    const { data: subscription, error: subscriptionError } = await admin.from("learning_subscriptions")
      .select("learner_id").eq("id", subscriptionId).eq("payment_domain", "live").maybeSingle();
    if (subscriptionError || !subscription?.learner_id) return false;
    return await sendReceipt(payment, { learnerId: subscription.learner_id, title: invoice.plan_name_snapshot, paidThrough: invoice.paid_through });
  } catch {
    console.error("payment.subscription_receipt_unavailable", { reference: payment.reference });
    return false;
  }
}
