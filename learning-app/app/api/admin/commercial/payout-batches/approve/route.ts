import { PaystackLiveBalancePreflightError } from "@/app/lib/payments/paystack";
import { NextResponse } from "next/server";
import { approveInstructorLivePayoutBatch, submitInstructorLivePayoutBatch } from "@/app/lib/admin/instructor-payout-transfer";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { createClient } from "@/app/lib/supabase/server";

export async function POST(request: Request) {
  if (process.env.LEARNING_LIVE_PAYOUT_BATCH_APPROVAL_ENABLED !== "true") {
    return NextResponse.json({ code: "live_payout_approval_disabled" }, { status: 503 });
  }
  if (!isLearningBrowserOrigin(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const { data: isAdmin } = await supabase.rpc("is_growvelt_learning_admin");
  if (isAdmin !== true) return NextResponse.json({ code: "forbidden" }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await readBoundedJsonObject(request, 4096); }
  catch (error) {
    return NextResponse.json({ code: "invalid_request" }, { status: error instanceof JsonBodyError ? error.status : 400, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!body || typeof body.instructorId !== "string" || !Number.isSafeInteger(body.payoutProfileId)
    || !Array.isArray(body.earningIds) || body.earningIds.length < 1 || body.earningIds.length > 100
    || !body.earningIds.every(id => Number.isSafeInteger(id) && Number(id) > 0)
    || !Number.isSafeInteger(body.confirmedAmountMinor) || Number(body.confirmedAmountMinor) < 10000
    || typeof body.idempotencyKey !== "string" || !/^[a-z][a-z0-9:_-]{2,120}$/.test(body.idempotencyKey)
    || (body.requestId !== undefined && (!Number.isSafeInteger(body.requestId) || Number(body.requestId) <= 0))) {
    return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  }
  const send = body.sendAfterApproval === true;
  if (send && process.env.LEARNING_LIVE_PAYOUT_BATCH_SUBMISSION_ENABLED !== "true") {
    return NextResponse.json({ code: "live_payout_submission_disabled" }, {status: 503});
  }
  try {
    const batch = await approveInstructorLivePayoutBatch({
      instructorId: body.instructorId, payoutProfileId: Number(body.payoutProfileId),
      earningIds: body.earningIds.map(Number), confirmedAmountMinor: Number(body.confirmedAmountMinor),
      idempotencyKey: body.idempotencyKey,
      ...(body.requestId === undefined ? {} : { requestId: Number(body.requestId) }),
    }, user.id);
    if (send && batch.batch_id) {
      try {
        const transfer = await submitInstructorLivePayoutBatch(batch.batch_id, "batch:approved:" + batch.batch_id, user.id);
        return NextResponse.json({ ...batch, status: transfer.status }, { headers: { "Cache-Control": "no-store" } });
      } catch (error) {
        if (error instanceof PaystackLiveBalancePreflightError) {
          return NextResponse.json({ ...batch, status: "balance_check_failed", requiredMinor: error.requiredMinor }, { headers: { "Cache-Control": "no-store" } });
        }
        return NextResponse.json({ ...batch, status: "check_transfer_status" }, { headers: { "Cache-Control": "no-store" } });
      }
    }
    return NextResponse.json({ status: "approved", ...batch }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ code: "live_payout_batch_approval_requires_review" }, { status: 409 });
  }
}
