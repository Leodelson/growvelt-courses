import { NextResponse } from "next/server";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { createClient } from "@/app/lib/supabase/server";
import { createAdminClient } from "@/app/lib/supabase/admin";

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
  try { body = await readBoundedJsonObject(request, 1024); }
  catch (error) {
    return NextResponse.json({ code: "invalid_request" }, { status: error instanceof JsonBodyError ? error.status : 400,
      headers: { "Cache-Control": "private, no-store" } });
  }
  const requestId = body?.requestId;
  if (!Number.isSafeInteger(requestId) || Number(requestId) <= 0) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const { data, error } = await createAdminClient().rpc("decline_learning_instructor_live_payout_request", {
    p_operator_id: user.id, p_request_id: Number(requestId),
  });
  if (error || data !== true) return NextResponse.json({ code: "request_cannot_be_declined" }, { status: 409 });
  return NextResponse.json({ status: "declined" }, { headers: { "Cache-Control": "no-store" } });
}
