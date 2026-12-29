import { NextResponse } from "next/server";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { createClient } from "@/app/lib/supabase/server";

async function requireApprovedInstructor() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { response: NextResponse.json({ code: "unauthorized" }, { status: 401 }) } as const;
  const { data: approved, error } = await supabase.rpc("is_approved_growvelt_instructor");
  if (error || approved !== true) return { response: NextResponse.json({ code: "forbidden" }, { status: 403 }) } as const;
  return { supabase, user } as const;
}

function requestFeatureEnabled() {
  return process.env.LEARNING_LIVE_PAYOUT_BATCH_APPROVAL_ENABLED === "true";
}

export async function GET() {
  const auth = await requireApprovedInstructor();
  if ("response" in auth) return auth.response;
  if (!requestFeatureEnabled()) return NextResponse.json({ code: "payout_requests_unavailable" }, { status: 503 });
  const [stateResult, requestsResult] = await Promise.all([
    auth.supabase.rpc("get_own_learning_live_payout_request_state"),
    auth.supabase.rpc("list_own_learning_live_payout_requests_with_fee", { p_limit: 20 }),
  ]);
  if (stateResult.error || requestsResult.error) return NextResponse.json({ code: "payout_request_state_unavailable" }, { status: 503 });
  return NextResponse.json({ state: (stateResult.data ?? [])[0] ?? null, requests: requestsResult.data ?? [] }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  if (!isLearningBrowserOrigin(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const auth = await requireApprovedInstructor();
  if ("response" in auth) return auth.response;
  if (!requestFeatureEnabled()) return NextResponse.json({ code: "payout_requests_unavailable" }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await readBoundedJsonObject(request, 1024); }
  catch (error) {
    return NextResponse.json({ code: "invalid_request" }, { status: error instanceof JsonBodyError ? error.status : 400,
      headers: { "Cache-Control": "private, no-store" } });
  }
  if (![body.gross, body.fee, body.profile].every(value => Number.isSafeInteger(value) && Number(value) > 0)) {
    return NextResponse.json({ code: "quote_changed" }, { status: 409 });
  }
  const idempotencyKey = body?.idempotencyKey;
  if (typeof idempotencyKey !== "string" || !/^withdrawal-request:[0-9a-f-]{36}$/.test(idempotencyKey)) {
    return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  }
  const { data, error } = await auth.supabase.rpc("request_quoted_ngn_withdrawal", {
    p_gross: body.gross, p_fee: body.fee, p_profile: body.profile,
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    const message = (error.message ?? "").toLowerCase();
    if (message.includes("quote changed")) return NextResponse.json({ code: "quote_changed" }, { status: 409 });
    if (message.includes("minimum payout")) return NextResponse.json({ code: "minimum_not_met" }, { status: 409 });
    if (message.includes("between paystack fee tiers")) return NextResponse.json({ code: "fee_tier_gap" }, { status: 409 });
    if (message.includes("active live payout destination")) return NextResponse.json({ code: "live_destination_required" }, { status: 409 });
    if (message.includes("open withdrawal request")) return NextResponse.json({ code: "request_already_open" }, { status: 409 });
    return NextResponse.json({ code: "payout_request_unavailable" }, { status: 409 });
  }
  const created = (data ?? [])[0];
  if (!created?.request_id || !created?.request_reference) return NextResponse.json({ code: "payout_request_unavailable" }, { status: 503 });
  return NextResponse.json({ request: created }, { status: created.was_existing ? 200 : 201,
    headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(request: Request) {
  if (!isLearningBrowserOrigin(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const auth = await requireApprovedInstructor();
  if ("response" in auth) return auth.response;
  if (!requestFeatureEnabled()) return NextResponse.json({ code: "payout_requests_unavailable" }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await readBoundedJsonObject(request, 1024); }
  catch (error) {
    return NextResponse.json({ code: "invalid_request" }, { status: error instanceof JsonBodyError ? error.status : 400,
      headers: { "Cache-Control": "private, no-store" } });
  }
  const requestId = body?.requestId;
  if (!Number.isSafeInteger(requestId) || Number(requestId) <= 0) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const { data, error } = await auth.supabase.rpc("cancel_own_learning_live_payout_request", { p_request_id: Number(requestId) });
  if (error) return NextResponse.json({ code: "payout_request_unavailable" }, { status: 409 });
  if (data !== true) return NextResponse.json({ code: "request_cannot_be_cancelled" }, { status: 409 });
  return NextResponse.json({ status: "cancelled" }, { headers: { "Cache-Control": "no-store" } });
}
