import { reconcileTestUsdOrder } from "@/app/lib/payments/test-usd-reconciliation";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { digestPaystackPayload, getPaystackConfig, isPaystackCompanyReversalEvent, parsePaystackChargeSuccess, parsePaystackCompanyChargeSuccess, parsePaystackCompanyReversalNotice, parsePaystackDisputeEvent, parsePaystackRefundEvent, parsePaystackTestTransferEvent, parsePaystackTransferEvent, verifyPaystackCompanyTransaction, verifyPaystackLiveSubscriptionTransaction, verifyPaystackSignature, verifyPaystackTestSubscriptionTransaction, verifyPaystackTransaction } from "@/app/lib/payments/paystack";
import { getOrderNotificationContext, paymentOperationsRecipient, sendCoursePaymentReceipt, sendPaymentNotification, sendSubscriptionPaymentReceipt } from "@/app/lib/email/payment-notifications";
import { recordCompanyPaymentManualReview } from "@/app/lib/company/payment-exceptions";
import { parsePaystackLiveSubscriptionWebhook, parsePaystackTestSubscriptionWebhook, type PaystackSubscriptionWebhookEvent } from "@/app/lib/payments/paystack-subscription-core";
import { canProcessLiveSubscriptionEvents, canProcessTestSubscriptionEvents } from "@/app/lib/subscriptions/feature";
import { JsonBodyError, readBoundedText } from "@/app/lib/security/json-body";
import { sendConfirmedInstructorLivePayoutReceipt } from "@/app/lib/admin/instructor-payout-transfer";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

type SubscriptionWebhookEvent = PaystackSubscriptionWebhookEvent<"test" | "live">;
type VerifiedSubscriptionTransaction = Awaited<ReturnType<typeof verifyPaystackTestSubscriptionTransaction>>
  | Awaited<ReturnType<typeof verifyPaystackLiveSubscriptionTransaction>>;

function subscriptionCheckoutMetadata(payload: unknown, paymentDomain: "test" | "live") {
  const data = record(record(payload)?.data);
  const metadata = record(data?.metadata);
  if (metadata?.product !== "growvelt_learning_subscription" || metadata.environment !== paymentDomain) return null;
  const subscriptionId = typeof metadata.subscription_id === "string" && UUID_PATTERN.test(metadata.subscription_id)
    ? metadata.subscription_id : null;
  const invoiceId = typeof metadata.invoice_id === "string" && UUID_PATTERN.test(metadata.invoice_id)
    ? metadata.invoice_id : null;
  return { subscriptionId, invoiceId };
}

function subscriptionEventPayload(event: SubscriptionWebhookEvent, verified: VerifiedSubscriptionTransaction | null) {
  switch (event.kind) {
    case "initial_charge_success":
      return {
        status: "success", reference: event.reference, transaction_id: event.transactionId,
        subscription_code: event.subscriptionCode, amount_minor: verified?.requestedAmountMinor ?? event.amountMinor,
        currency: "NGN", paid_at: verified?.paidAt ?? null,
      };
    case "invoice_create":
    case "invoice_payment_failed":
    case "invoice_update":
      return {
        invoice_code: event.invoiceCode, subscription_code: event.subscriptionCode, amount_minor: event.amountMinor,
        currency: event.currency, status: event.status, period_starts_at: event.periodStartsAt,
        paid_through: event.paidThrough, transaction_reference: event.transactionReference,
        ...(verified ? { paid_at: verified.paidAt, transaction_id: verified.transactionId } : {}),
      };
    case "subscription_create":
    case "subscription_not_renew":
    case "subscription_disable":
      return {
        subscription_code: event.subscriptionCode, status: event.status,
        plan_code: event.planCode, customer_code: event.customerCode,
      };
    case "renewal_charge_success":
      return null;
  }
}

async function handleSubscriptionWebhook(event: SubscriptionWebhookEvent, payload: unknown, rawBody: string, paymentDomain: "test" | "live") {
  // Renewal invoice events carry the invoice code and are the authoritative
  // join for recurring payments. A bare charge event is not enough to choose
  // a local billing period, so acknowledge it without mutating state.
  if (event.kind === "renewal_charge_success") return NextResponse.json({ received: true, processing: "awaiting_invoice_event" });

  const admin = createAdminClient();
  let subscriptionId: string | null = null;
  let invoiceId: string | null = null;
  let subscriptionCode: string | null = null;
  const checkoutMetadata = subscriptionCheckoutMetadata(payload, paymentDomain);

  if (event.kind === "initial_charge_success") {
    if (!checkoutMetadata?.subscriptionId || !checkoutMetadata.invoiceId) {
      return NextResponse.json({ code: "subscription_checkout_correlation_missing" }, { status: 503 });
    }
    subscriptionId = checkoutMetadata.subscriptionId;
    invoiceId = checkoutMetadata.invoiceId;
    subscriptionCode = event.subscriptionCode;
  } else if (event.kind === "subscription_create" && checkoutMetadata?.subscriptionId) {
    subscriptionId = checkoutMetadata.subscriptionId;
    subscriptionCode = event.subscriptionCode;
  } else {
    subscriptionCode = event.subscriptionCode;
  }

  let subscriptionQuery = admin.from("learning_subscriptions")
    .select("id,paystack_subscription_code,payment_domain")
    .eq("payment_domain", paymentDomain);
  subscriptionQuery = subscriptionId
    ? subscriptionQuery.eq("id", subscriptionId)
    : subscriptionQuery.eq("paystack_subscription_code", subscriptionCode ?? "");
  const { data: matchedSubscription, error: subscriptionError } = await subscriptionQuery.maybeSingle();
  if (subscriptionError) {
    console.error("subscription.webhook_correlation_lookup_failed", { eventType: event.kind, code: subscriptionError.code });
    return NextResponse.json({ code: "subscription_correlation_deferred" }, { status: 500 });
  }
  let subscription = matchedSubscription;
  if (!subscription && event.kind === "subscription_create" && !checkoutMetadata?.subscriptionId
    && event.planCode && event.customerEmail) {
    const { data: plan, error: planError } = await admin.from("learning_subscription_plans")
      .select("id").eq("paystack_plan_code", event.planCode).eq("payment_domain", paymentDomain).maybeSingle();
    if (planError) {
      console.error("subscription.webhook_plan_correlation_failed", { code: planError.code });
      return NextResponse.json({ code: "subscription_correlation_deferred" }, { status: 500 });
    }
    if (plan) {
      const { data: profiles, error: profileError } = await admin.from("profiles")
        .select("id").eq("email", event.customerEmail).limit(2);
      if (profileError) {
        console.error("subscription.webhook_customer_correlation_failed", { code: profileError.code });
        return NextResponse.json({ code: "subscription_correlation_deferred" }, { status: 500 });
      }
      if (profiles?.length === 1) {
        const { data: candidates, error: candidateError } = await admin.from("learning_subscriptions")
          .select("id,paystack_subscription_code,payment_domain")
          .eq("plan_id", plan.id).eq("learner_id", profiles[0].id).eq("payment_domain", paymentDomain)
          .is("paystack_subscription_code", null).limit(2);
        if (candidateError) {
          console.error("subscription.webhook_customer_correlation_failed", { code: candidateError.code });
          return NextResponse.json({ code: "subscription_correlation_deferred" }, { status: 500 });
        }
        if (candidates?.length === 1) subscription = candidates[0];
      }
    }
  }
  if (!subscription || subscription.payment_domain !== paymentDomain) {
    return NextResponse.json({ code: "subscription_correlation_deferred" }, { status: 503 });
  }
  subscriptionId = subscription.id as string;
  if (subscriptionCode && subscription.paystack_subscription_code
    && subscription.paystack_subscription_code !== subscriptionCode) {
    return NextResponse.json({ code: "subscription_correlation_conflict" }, { status: 409 });
  }

  if (invoiceId) {
    const { data: invoice, error: invoiceError } = await admin.from("learning_subscription_invoices")
      .select("id,subscription_id,provider_reference")
      .eq("id", invoiceId).eq("subscription_id", subscriptionId).eq("payment_domain", paymentDomain).maybeSingle();
    if (invoiceError || !invoice || invoice.provider_reference !== (event.kind === "initial_charge_success" ? event.reference : null)) {
      console.error("subscription.webhook_invoice_correlation_failed", { eventType: event.kind, code: invoiceError?.code });
      return NextResponse.json({ code: "subscription_invoice_correlation_deferred" }, { status: 503 });
    }
  }

  if (event.kind === "subscription_create" && !event.planCode) {
    return NextResponse.json({ code: "subscription_plan_correlation_missing" }, { status: 503 });
  }
  if (event.kind === "invoice_create" && !["success", "pending", "attention", "failed"].includes(event.status)) {
    return NextResponse.json({ received: true, processing: "unsupported_invoice_status" });
  }

  let verified: VerifiedSubscriptionTransaction | null = null;
  let verifiedReference: string | null = null;
  if (event.kind === "initial_charge_success") verifiedReference = event.reference;
  if (event.kind === "invoice_update" && ["success", "paid"].includes(event.status)) {
    verifiedReference = event.transactionReference;
    if (!verifiedReference) return NextResponse.json({ code: "subscription_payment_reference_missing" }, { status: 503 });
  }
  if (verifiedReference) {
    try {
      verified = paymentDomain === "live"
        ? await verifyPaystackLiveSubscriptionTransaction(verifiedReference)
        : await verifyPaystackTestSubscriptionTransaction(verifiedReference);
      const expectedAmount = event.kind === "initial_charge_success" ? event.amountMinor : event.kind === "invoice_update" ? event.amountMinor : null;
      if (verified.status !== "success" || verified.reference !== verifiedReference || verified.domain !== paymentDomain
        || (event.kind === "initial_charge_success" && verified.transactionId !== event.transactionId)
        || (verified.amountMinor < verified.requestedAmountMinor)
        || (event.kind === "initial_charge_success" && paymentDomain === "test" && verified.amountMinor !== event.amountMinor)
        || (expectedAmount !== null && verified.requestedAmountMinor !== expectedAmount
          && !(event.kind === "initial_charge_success" && paymentDomain === "live" && verified.amountMinor === expectedAmount))
        || (event.kind === "initial_charge_success" && verified.subscriptionId && verified.subscriptionId !== subscriptionId)
        || (event.kind === "initial_charge_success" && verified.invoiceId && verified.invoiceId !== invoiceId)) {
        throw new Error("Paystack transaction did not match the signed subscription event and local invoice.");
      }
    } catch (error) {
      console.error("subscription.webhook_verification_deferred", { eventType: event.kind, message: error instanceof Error ? error.message : "Verification failed" });
      return NextResponse.json({ code: "subscription_verification_deferred" }, { status: 500 });
    }
  }

  // Pending invoice updates are not final payment evidence and the lifecycle
  // database processor treats only success/paid as a payment confirmation.
  if (event.kind === "invoice_update" && !["success", "paid", "failed", "attention"].includes(event.status)) {
    return NextResponse.json({ received: true, processing: "non_terminal_invoice_update" });
  }

  const eventType = event.kind === "initial_charge_success" ? "charge.success"
    : event.kind === "invoice_create" ? "invoice.create"
      : event.kind === "invoice_payment_failed" ? "invoice.payment_failed"
        : event.kind === "invoice_update" ? "invoice.update"
          : event.kind === "subscription_create" ? "subscription.create"
            : event.kind === "subscription_not_renew" ? "subscription.not_renew"
              : "subscription.disable";
  const sanitizedPayload = subscriptionEventPayload(event, verified);
  if (!sanitizedPayload) return NextResponse.json({ received: true, processing: "ignored" });

  const { data: received, error: receiveError } = await admin.rpc("receive_learning_subscription_provider_event", {
    p_provider_event_id: event.eventId,
    p_event_type: eventType,
    p_payload_digest: digestPaystackPayload(rawBody),
    p_sanitized_payload: sanitizedPayload,
    p_subscription_id: subscriptionId,
    p_invoice_id: invoiceId,
    p_payment_domain: paymentDomain,
  });
  const receipt = (received as Array<{ event_id?: number; outcome?: string }> | null)?.[0];
  if (receiveError || !receipt?.event_id) {
    console.error("subscription.webhook_receive_failed", { eventType, code: receiveError?.code });
    return NextResponse.json({ code: "subscription_receipt_deferred" }, { status: 500 });
  }
  if (receipt.outcome === "duplicate_conflict") {
    return NextResponse.json({ code: "subscription_receipt_conflict" }, { status: 409 });
  }
  const verifiedTransaction = verified ? {
    reference: verified.reference, transaction_id: verified.transactionId,
    requested_amount_minor: verified.requestedAmountMinor, status: verified.status,
    domain: verified.domain, currency: verified.currency, paid_at: verified.paidAt,
  } : null;
  const { data: processed, error: processError } = await admin.rpc("process_learning_subscription_provider_event", {
    p_event_id: receipt.event_id, p_verified_transaction: verifiedTransaction,
  });
  if (processError) {
    console.error("subscription.webhook_processing_deferred", { eventType, eventId: receipt.event_id, code: processError.code });
    return NextResponse.json({ received: true, processing: "deferred" }, { status: 500 });
  }

  // A verified initial charge may already disclose the provider subscription
  // code. Save that mapping so later renewal and cancellation events can be
  // correlated. A retry safely retries this idempotent null-to-value update.
  if (event.kind === "initial_charge_success" && event.subscriptionCode
    && subscription.paystack_subscription_code !== event.subscriptionCode) {
    const { data: linked, error: linkError } = await admin.from("learning_subscriptions")
      .update({ paystack_subscription_code: event.subscriptionCode })
      .eq("id", subscriptionId).eq("payment_domain", paymentDomain).is("paystack_subscription_code", null)
      .select("id").maybeSingle();
    if (linkError) {
      console.error("subscription.webhook_provider_mapping_deferred", { eventId: receipt.event_id, code: linkError.code });
      return NextResponse.json({ received: true, processing: "mapping_deferred" }, { status: 500 });
    }
    if (!linked) {
      const { data: current, error: currentError } = await admin.from("learning_subscriptions")
        .select("paystack_subscription_code").eq("id", subscriptionId).eq("payment_domain", paymentDomain).maybeSingle();
      if (currentError || current?.paystack_subscription_code !== event.subscriptionCode) {
        return NextResponse.json({ code: "subscription_provider_mapping_conflict" }, { status: 409 });
      }
    }
  }

  if (event.kind === "initial_charge_success" && verified && invoiceId) {
    const finalizer = paymentDomain === "live"
      ? "finalize_learning_live_subscription_initial_period"
      : "finalize_learning_test_subscription_initial_period";
    const { error: periodError } = await admin.rpc(finalizer, {
      p_subscription_id: subscriptionId,
      p_invoice_id: invoiceId,
      p_provider_transaction_id: verified.transactionId,
      p_paid_at: verified.paidAt,
    });
    if (periodError) {
      console.error("subscription.initial_period_finalization_deferred", { reference: event.reference, code: periodError.code });
      return NextResponse.json({ code: "subscription_period_finalization_deferred" }, { status: 500 });
    }
  }

  const outcome = (processed as Array<{ outcome?: string }> | null)?.[0]?.outcome ?? "processed";
  if (paymentDomain === "live" && verified && ["processed", "already_processed", "already_paid"].includes(outcome)) {
    const sent = await sendSubscriptionPaymentReceipt(verified, subscriptionId, invoiceId);
    if (!sent) return NextResponse.json({ code: "subscription_email_deferred" }, { status: 503 });
  }
  return NextResponse.json({ received: true, processing: outcome });
}

export async function POST(request: Request) {
  let config; try { config = getPaystackConfig(false); } catch { return NextResponse.json({ code: "not_configured" }, { status: 503 }); }
  let rawBody: string;
  try {
    rawBody = await readBoundedText(request, 262144);
  } catch (error) {
    const status = error instanceof JsonBodyError ? error.status : 400;
    return NextResponse.json({ code: "invalid_payload" }, { status, headers: { "Cache-Control": "no-store" } });
  }
  if (!rawBody) return NextResponse.json({ code: "invalid_payload" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  if (!verifyPaystackSignature(rawBody, request.headers.get("x-paystack-signature"), config.secretKey)) return NextResponse.json({ code: "invalid_signature" }, { status: 401 });
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    return NextResponse.json({ code: "invalid_payload" }, { status: 400 });
  }
  if (rawBody.includes("GRES-")||rawBody.includes("gres-")) {
    const {resourceEvent}=await import("@/app/lib/resources/market");
    const resource=await resourceEvent(payload,config.mode);
    if(resource)return resource;
  }
  if (config.mode === "test" && process.env.PAYMENTS_TEST_USD_CHECKOUT === "true"
    && process.env.PAYMENTS_TEST_USD_PREVIEW === "true") {
    const event = payload as { event?: unknown; data?: { currency?: unknown; reference?: unknown } } | null;
    const ref = event?.data?.reference;
    if (event?.event === "charge.success" && event.data?.currency === "USD"
      && typeof ref === "string" && /^GL-[A-F0-9]{32}$/.test(ref)) {
      try {
        await reconcileTestUsdOrder(ref);
        return NextResponse.json({ received: true });
      } catch {
        return NextResponse.json({ code: "sandbox_verification_pending" }, { status: 503 });
      }
    }
  }
  if (config.mode === "test" && canProcessTestSubscriptionEvents()) {
    const subscriptionEvent = parsePaystackTestSubscriptionWebhook(payload);
    if (subscriptionEvent) return handleSubscriptionWebhook(subscriptionEvent, payload, rawBody, "test");
  }
  if (config.mode === "live" && canProcessLiveSubscriptionEvents()) {
    const subscriptionEvent = parsePaystackLiveSubscriptionWebhook(payload);
    if (subscriptionEvent) return handleSubscriptionWebhook(subscriptionEvent, payload, rawBody, "live");
  }
  const liveBatchReconciliationEnabled = process.env.LEARNING_LIVE_PAYOUT_BATCH_RECONCILIATION_ENABLED === "true";
  const parsedTransfer = config.mode === "test" ? parsePaystackTestTransferEvent(payload)
    : liveBatchReconciliationEnabled ? parsePaystackTransferEvent(payload, "live") : null;
  const isLiveBatchTransfer = parsedTransfer?.domain === "live"
    && /^lpb-live-batch-[0-9]+-a[0-9]+$/.test(parsedTransfer.reference);
  const transfer = parsedTransfer?.domain !== "live" ? parsedTransfer
    : isLiveBatchTransfer && liveBatchReconciliationEnabled ? parsedTransfer : null;
  if (transfer) {
    const admin = createAdminClient();
    const receiveFunction = isLiveBatchTransfer ? "receive_paystack_live_instructor_payout_batch_event"
      : "receive_paystack_test_transfer_provider_event";
    const { data, error } = await admin.rpc(receiveFunction, {
      p_provenance: "provider_webhook", p_provider_event_id: transfer.eventId, p_payload_digest: digestPaystackPayload(rawBody), p_reference: transfer.reference,
      p_transfer_id: transfer.transferId, p_transfer_code: transfer.transferCode, p_status: transfer.status,
      p_amount_minor: transfer.amountMinor, p_currency: transfer.currency, p_actor_user_id: null,
    });
    if (error) { console.error("payout.transfer_webhook_receive_failed", { provider: "paystack", reference: transfer.reference, code: error.code }); return NextResponse.json({ code: "receipt_failed" }, { status: 500 }); }
    const receipt = (data as Array<{ provider_event_id?: number; outcome?: string }> | null)?.[0];
    if (!receipt?.provider_event_id) return NextResponse.json({ code: "receipt_conflict" }, { status: 409 });
    if (receipt.outcome === "duplicate_conflict") return NextResponse.json({ received: true, processing: "conflict" });
    const processFunction = isLiveBatchTransfer ? "process_paystack_live_instructor_payout_batch_event" : "process_learning_instructor_payout_provider_event";
    const { error: processError } = await admin.rpc(processFunction, { p_provider_event_id: receipt.provider_event_id });
    if (processError) console.error("payout.transfer_webhook_processing_deferred", { provider: "paystack", reference: transfer.reference, code: processError.code });
    if (!processError && isLiveBatchTransfer && transfer.status === "succeeded") {
      const receiptEmail = await sendConfirmedInstructorLivePayoutReceipt(transfer.reference);
      if (receiptEmail !== "sent") {
        console.error("payout.instructor_receipt_email_deferred", { reference: transfer.reference, status: receiptEmail });
        return NextResponse.json({ code: "payout_receipt_email_deferred" }, { status: 503 });
      }
    }
    return NextResponse.json({ received: true, processing: processError ? "deferred" : "processed" });
  }
  if (isPaystackCompanyReversalEvent(payload)) {
    // A signed refund/dispute notice is evidence to retain, not proof that
    // money moved. Company reversals need their own verified seat-level flow.
    const notice = parsePaystackCompanyReversalNotice(payload, config.mode);
    if (!notice) {
      console.error("company_learning.reversal_notice_invalid");
      return NextResponse.json({ code: "company_reversal_notice_invalid" }, { status: 503 });
    }
    const digest = digestPaystackPayload(rawBody);
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("receive_learning_company_reversal_notice", {
      p_provider_event_key: `${notice.eventType}:${notice.providerCaseId}:${digest.slice(0, 32)}`,
      p_payload_digest: digest,
      p_event_type: notice.eventType,
      p_provider_reference: notice.transactionReference,
      p_provider_case_id: notice.providerCaseId,
      p_provider_status: notice.providerStatus,
      p_reported_amount_minor: notice.amountMinor,
      p_currency: notice.currency,
      p_domain: notice.domain,
    });
    const receipt = (data as Array<{ event_id?: number; outcome?: string }> | null)?.[0];
    if (error || !receipt?.event_id) {
      console.error("company_learning.reversal_notice_receive_failed", { reference: notice.transactionReference, code: error?.code });
      return NextResponse.json({ code: "company_reversal_notice_deferred" }, { status: 500 });
    }
    await sendPaymentNotification({
      key: `company-reversal-manual-review:${receipt.event_id}`,
      type: "operator_reconciliation",
      recipient: paymentOperationsRecipient(),
      subject: "Growvelt company payment reversal needs review",
      heading: "A company payment notice needs verification",
      message: `Paystack sent ${notice.eventType} for company payment ${notice.transactionReference}. Review inbox event ${receipt.event_id} and verify the provider outcome before changing any employee access or financial records. This signed notice alone has not reversed the sale.`,
    });
    return NextResponse.json({ received: true, processing: "pending_manual_review" });
  }
  const dispute = parsePaystackDisputeEvent(payload, config.mode);
  if (dispute) {
    const admin = createAdminClient();
    const receiveFunction = config.mode === "live" ? "receive_paystack_live_dispute_event" : "receive_paystack_test_dispute_event";
    const { data: received, error: receiveError } = await admin.rpc(receiveFunction, {
      p_provider_event_id: dispute.eventId, p_payload_digest: digestPaystackPayload(rawBody), p_event_type: dispute.eventType,
      p_transaction_reference: dispute.transactionReference, p_provider_case_id: dispute.disputeId, p_provider_status: dispute.status,
      p_resolution: dispute.resolution, p_amount_minor: dispute.amountMinor, p_currency: dispute.currency, p_domain: dispute.domain,
      p_category: dispute.category, p_reason: dispute.reason, p_deadline: dispute.deadline, p_payload: dispute.payload,
    });
    if (receiveError) { console.error("dispute.webhook_receive_failed", { provider: "paystack", transactionReference: dispute.transactionReference, code: receiveError.code }); return NextResponse.json({ code: "receipt_failed" }, { status: 500 }); }
    const receipt = (received as Array<{ outcome?: string; event_id?: number }> | null)?.[0];
    if (!receipt?.event_id || receipt.outcome === "duplicate_payload_mismatch") return NextResponse.json({ code: "receipt_conflict" }, { status: 409 });
    const processFunction = config.mode === "live" ? "process_paystack_live_dispute_event" : "process_paystack_test_dispute_event";
    const { data, error } = await admin.rpc(processFunction, { p_event_id: receipt.event_id });
    if (error) { console.error("dispute.webhook_processing_deferred", { provider: "paystack", transactionReference: dispute.transactionReference, eventId: receipt.event_id, code: error.code }); await sendPaymentNotification({key:`reconciliation:dispute-deferred:${receipt.event_id}`,type:"operator_reconciliation",recipient:paymentOperationsRecipient(),subject:"Growvelt dispute processing deferred",heading:"A dispute event needs attention",message:`Review order ${dispute.transactionReference} in Payment Operations; signed event processing was deferred.`}); return NextResponse.json({ received: true, processing: "deferred" }); }
    const outcome = (data as Array<{ outcome?: string }> | null)?.[0]?.outcome;
    if (outcome && !["action_required", "under_review", "won", "lost", "already_processed"].includes(outcome)) console.error("dispute.webhook_manual_review", { provider: "paystack", transactionReference: dispute.transactionReference, eventId: receipt.event_id, outcome });
    if (["charge.dispute.create", "charge.dispute.remind"].includes(dispute.eventType)) await sendPaymentNotification({ key: `dispute:${dispute.eventId}`, type: "operator_dispute", recipient: paymentOperationsRecipient(), subject: "Growvelt dispute action required", heading: "A Paystack dispute needs review", message: `Review dispute ${dispute.disputeId} for order ${dispute.transactionReference}${dispute.deadline ? ` before ${dispute.deadline}` : ""}. The Paystack deadline remains authoritative.` });
    if (outcome === "lost") { const context = await getOrderNotificationContext(dispute.transactionReference); if (context) await sendPaymentNotification({ key: `access-revoked:chargeback:${receipt.event_id}`, type: "access_revoked", recipient: context.email, subject: "Growvelt course access updated", heading: "Course access has ended", message: `Paystack confirmed a financial reversal for ${context.courseTitle}. Future access has ended while historical learning activity remains retained.`, orderId: context.orderId }); }
    if (outcome && !["action_required", "under_review", "won", "lost", "already_processed"].includes(outcome)) await sendPaymentNotification({ key: `reconciliation:dispute:${receipt.event_id}`, type: "operator_reconciliation", recipient: paymentOperationsRecipient(), subject: "Growvelt dispute reconciliation attention", heading: "A dispute event needs attention", message: `Review order ${dispute.transactionReference} in Payment Operations. Outcome: ${outcome}.` });
    return NextResponse.json({ received: true });
  }
  const refund = parsePaystackRefundEvent(payload, config.mode);
  if (refund) {
    const admin = createAdminClient();
    const receiveFunction = config.mode === "live" ? "receive_paystack_live_refund_event" : "receive_paystack_test_refund_event";
    const { data: received, error: receiveError } = await admin.rpc(receiveFunction, {
      p_provider_event_id: refund.eventId, p_payload_digest: digestPaystackPayload(rawBody), p_transaction_reference: refund.transactionReference,
      p_provider_case_id: refund.refundId, p_provider_status: refund.status, p_amount_minor: refund.amountMinor,
      p_currency: refund.currency, p_domain: refund.domain, p_payload: refund.payload,
    });
    if (receiveError) { console.error("refund.webhook_receive_failed", { provider: "paystack", transactionReference: refund.transactionReference, code: receiveError.code }); return NextResponse.json({ code: "receipt_failed" }, { status: 500 }); }
    const receipt = (received as Array<{ outcome?: string; event_id?: number }> | null)?.[0];
    if (!receipt?.event_id || receipt.outcome === "duplicate_payload_mismatch") return NextResponse.json({ code: "receipt_conflict" }, { status: 409 });
    const processFunction = config.mode === "live" ? "process_paystack_live_refund_event" : "process_paystack_test_refund_event";
    const { data, error } = await admin.rpc(processFunction, { p_event_id: receipt.event_id });
    if (error) { console.error("refund.webhook_processing_deferred", { provider: "paystack", transactionReference: refund.transactionReference, eventId: receipt.event_id, code: error.code }); const context=await getOrderNotificationContext(refund.transactionReference); if(context) await sendPaymentNotification({key:`refund-attention:deferred:${receipt.event_id}`,type:"refund_attention",recipient:context.email,subject:"Your Growvelt refund needs attention",heading:"Your refund is being reviewed",message:`Growvelt received a refund update for ${context.courseTitle}, but processing needs attention. This is not a completed refund.`,orderId:context.orderId}); return NextResponse.json({ received: true, processing: "deferred" }); }
    const outcome = (data as Array<{ outcome?: string }> | null)?.[0]?.outcome;
    if (outcome && !["pending", "processing", "needs_attention", "failed", "refunded", "already_processed"].includes(outcome)) console.error("refund.webhook_manual_review", { provider: "paystack", transactionReference: refund.transactionReference, eventId: receipt.event_id, outcome });
    const refundContext = await getOrderNotificationContext(refund.transactionReference);
    if (refundContext && outcome === "refunded") {
      await sendPaymentNotification({ key: `refund-processed:${receipt.event_id}`, type: "refund_processed", recipient: refundContext.email, subject: "Your Growvelt refund was processed", heading: "Your refund was processed", message: `Paystack has confirmed the full refund for ${refundContext.courseTitle}. Provider processing time may still affect when funds appear.`, orderId: refundContext.orderId });
      await sendPaymentNotification({ key: `access-revoked:refund:${receipt.event_id}`, type: "access_revoked", recipient: refundContext.email, subject: "Growvelt course access updated", heading: "Course access has ended", message: `Access to ${refundContext.courseTitle} ended after the processed refund. Your historical learning activity remains retained.`, orderId: refundContext.orderId });
    } else if (refundContext && ["failed", "needs_attention"].includes(outcome ?? refund.status)) await sendPaymentNotification({ key: `refund-attention:${receipt.event_id}`, type: "refund_attention", recipient: refundContext.email, subject: "Your Growvelt refund needs attention", heading: "Your refund needs attention", message: `The refund for ${refundContext.courseTitle} is not complete. Growvelt will review it; a pending or attention state is not a completed refund.`, orderId: refundContext.orderId });
    return NextResponse.json({ received: true });
  }
  const companyCharge = parsePaystackCompanyChargeSuccess(payload, config.mode);
  if (companyCharge) {
    // Paystack may add fees to the amount charged. Compare the original
    // requested amount with our locked purchase price after verifying the
    // transaction independently with Paystack.
    let verified;
    try {
      verified = await verifyPaystackCompanyTransaction(companyCharge.reference, config.mode);
      if (verified.transactionId !== companyCharge.transactionId || verified.amountMinor !== companyCharge.amountMinor) throw new Error("Company payment event did not match Paystack verification.");
    } catch (error) {
      console.error("company_learning.payment_webhook_verification_deferred", { reference: companyCharge.reference, message: error instanceof Error ? error.message : "Verification failed" });
      return NextResponse.json({ code: "verification_deferred" }, { status: 500 });
    }
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("finalize_learning_company_paid_course_purchase_by_reference", {
      p_provider_reference: companyCharge.reference,
      p_provider_transaction_id: companyCharge.transactionId,
      p_amount_minor: verified.requestedAmountMinor,
      p_currency: companyCharge.currency,
      p_domain: companyCharge.domain,
    });
    if (error) {
      console.error("company_learning.payment_webhook_finalization_deferred", { provider: "paystack", reference: companyCharge.reference, code: error.code });
      const manualReviewRecorded = await recordCompanyPaymentManualReview(companyCharge.reference).catch(() => false);
      if (manualReviewRecorded) {
        console.error("company_learning.payment_webhook_manual_review", { provider: "paystack", reference: companyCharge.reference });
        return NextResponse.json({ received: true, processing: "manual_review" });
      }
      return NextResponse.json({ code: "receipt_failed" }, { status: 500 });
    }
    const outcome = (data as Array<{ status?: string; granted_seat_count?: number }> | null)?.[0];
    return NextResponse.json({ received: true, processing: outcome?.status === "paid" ? "paid_and_assigned" : "already_processed", grantedSeats: outcome?.granted_seat_count ?? 0 });
  }
  const parsed = parsePaystackChargeSuccess(payload, config.mode);
  if (!parsed) return new NextResponse(null, { status: 204 });
  let verified;
  try {
    verified = await verifyPaystackTransaction(parsed.reference, config.mode);
    if (verified.status !== "success" || verified.transactionId !== parsed.transactionId || verified.amountMinor !== parsed.amountMinor) {
      throw new Error("Paystack verification did not match the signed charge event.");
    }
  } catch (error) {
    console.error("payment.webhook_verification_deferred", { provider: "paystack", reference: parsed.reference, message: error instanceof Error ? error.message : "Verification failed" });
    return NextResponse.json({ code: "verification_deferred" }, { status: 500 });
  }
  const verifiedPayload = {
    ...parsed.payload,
    amount: verified.requestedAmountMinor,
    requested_amount: verified.requestedAmountMinor,
    charged_amount: verified.amountMinor,
    fees: verified.feesMinor,
  };
  const admin = createAdminClient();
  const receiveFunction = config.mode === "live" ? "receive_paystack_live_charge_event" : "receive_paystack_test_charge_event";
  const processFunction = config.mode === "live" ? "process_paystack_live_charge_event" : "process_paystack_test_charge_event";
  const { data: received, error: receiveError } = await admin.rpc(receiveFunction, {
    p_provider_event_id: parsed.eventId, p_payload_digest: digestPaystackPayload(rawBody), p_reference: parsed.reference,
    p_provider_transaction_id: parsed.transactionId, p_amount_minor: verified.requestedAmountMinor, p_currency: parsed.currency, p_domain: parsed.domain, p_payload: verifiedPayload,
  });
  if (receiveError) { console.error("payment.webhook_receive_failed", { provider: "paystack", reference: parsed.reference, code: receiveError.code }); return NextResponse.json({ code: "receipt_failed" }, { status: 500 }); }
  const receipt = (received as Array<{ outcome?: string; event_id?: number }> | null)?.[0];
  if (!receipt?.event_id || receipt.outcome === "duplicate_payload_mismatch") {
    console.error("payment.webhook_receipt_conflict", { provider: "paystack", reference: parsed.reference, outcome: receipt?.outcome ?? "missing_receipt" });
    return NextResponse.json({ code: "receipt_conflict" }, { status: 409 });
  }
  const { data, error } = await admin.rpc(processFunction, { p_event_id: receipt.event_id });
  if (error) { console.error("payment.webhook_processing_deferred", { provider: "paystack", reference: parsed.reference, eventId: receipt.event_id, code: error.code }); const context=await getOrderNotificationContext(parsed.reference); if(context) await sendPaymentNotification({key:`payment-attention:deferred:${receipt.event_id}`,type:"payment_attention",recipient:context.email,subject:"Your Growvelt payment needs attention",heading:"Your payment is being reviewed",message:`Growvelt confirmed payment information for ${context.courseTitle}, but access finalization needs attention. Please do not pay again.`,orderId:context.orderId}); return NextResponse.json({ received: true, processing: "deferred" }); }
  const outcome = (data as Array<{ outcome?: string }> | null)?.[0]?.outcome;
  if (verified.domain === "live" && ["paid_and_enrolled", "already_paid", "already_processed"].includes(outcome ?? "")) {
    if (!await sendCoursePaymentReceipt(verified)) {
      return NextResponse.json({ code: "course_receipt_email_deferred" }, { status: 503 });
    }
    return NextResponse.json({ received: true });
  }
  if (outcome && !["paid_and_enrolled","already_processed","already_paid"].includes(outcome)) console.error("payment.webhook_manual_review", { provider: "paystack", reference: parsed.reference, eventId: receipt.event_id, outcome });
  const paymentContext = await getOrderNotificationContext(parsed.reference);
  if (paymentContext && outcome === "paid_and_enrolled") await sendPaymentNotification({ key: `payment-ready:${receipt.event_id}`, type: "payment_access_ready", recipient: paymentContext.email, subject: "Your Growvelt course is ready", heading: "Payment confirmed, access is ready", message: `Growvelt confirmed your payment for ${paymentContext.courseTitle}. The course is now available in My Courses.`, orderId: paymentContext.orderId });
  else if (paymentContext && outcome && !["already_processed","already_paid"].includes(outcome)) await sendPaymentNotification({ key: `payment-attention:${receipt.event_id}`, type: "payment_attention", recipient: paymentContext.email, subject: "Your Growvelt payment needs attention", heading: "Your payment is being reviewed", message: `Growvelt received payment information for ${paymentContext.courseTitle}, but access finalization needs attention. Please do not pay again.`, orderId: paymentContext.orderId });
  return NextResponse.json({ received: true });
}
