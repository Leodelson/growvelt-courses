import { NextResponse } from "next/server";
import { finalizeInstructorLivePayoutBatchOtp } from "@/app/lib/admin/instructor-payout-transfer";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { createClient } from "@/app/lib/supabase/server";

export async function POST(request: Request) {
  if (process.env.LEARNING_LIVE_PAYOUT_BATCH_SUBMISSION_ENABLED !== "true"
    || process.env.LEARNING_LIVE_PAYOUT_BATCH_OTP_ENABLED !== "true") {
    return NextResponse.json({ code: "live_otp_finalization_disabled" }, { status: 503 });
  }
  if (!isLearningBrowserOrigin(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const { data: isAdmin } = await supabase.rpc("is_growvelt_learning_admin");
  if (isAdmin !== true) return NextResponse.json({ code: "forbidden" }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await readBoundedJsonObject(request, 1024); }
  catch (error) {
    return NextResponse.json({ code: "invalid_request" }, { status: error instanceof JsonBodyError ? error.status : 400, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!body || !Number.isSafeInteger(body.attemptId) || Number(body.attemptId) <= 0
    || typeof body.otp !== "string" || !/^\d{6}$/.test(body.otp)) {
    return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  }
  try {
    const result = await finalizeInstructorLivePayoutBatchOtp(Number(body.attemptId), body.otp, user.id);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ code: "live_batch_otp_requires_verification" }, { status: 409 });
  }
}
