import { NextResponse } from "next/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createPaystackLiveTransferRecipient, createPaystackTestTransferRecipient, resolvePaystackLiveAccount, resolvePaystackTestAccount } from "@/app/lib/payments/paystack";
import { isSameOriginRequest } from "@/app/lib/security/request-origin";
import { createClient } from "@/app/lib/supabase/server";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";

type ProfileResult = {
  payout_profile_id: number;
  status: "active" | "disabled";
  provider_domain: "test" | "live";
  recipient_code: string;
  bank_name: string;
  account_name: string;
  account_last4: string;
  created_at: string;
};

async function requireApprovedInstructor() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { response: NextResponse.json({ code: "unauthorized" }, { status: 401 }) } as const;
  const { data: approved, error } = await supabase.rpc("is_approved_growvelt_instructor");
  if (error || approved !== true) return { response: NextResponse.json({ code: "forbidden" }, { status: 403 }) } as const;
  return { user } as const;
}

export async function GET() {
  const auth = await requireApprovedInstructor();
  if ("response" in auth) return auth.response;
  // The read RPC intentionally derives auth.uid() from the signed-in session;
  // do not replace this with a service-role read that could lose ownership scope.
  const { data, error } = await (await createClient()).rpc("get_own_learning_instructor_payout_profiles");
  if (error) return NextResponse.json({ code: "profile_unavailable" }, { status: 503 });
  return NextResponse.json({ profiles: data ?? [] });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const auth = await requireApprovedInstructor();
  if ("response" in auth) return auth.response;
  let body: { accountNumber?: unknown; bankCode?: unknown; domain?: unknown };
  try { body = await readBoundedJsonObject(request, 1024); }
  catch (error) { return NextResponse.json({ code: "invalid_account_details" }, { status: error instanceof JsonBodyError ? error.status : 400, headers: { "Cache-Control": "private, no-store" } }); }
  const accountNumber = typeof body?.accountNumber === "string" ? body.accountNumber.trim() : "";
  const bankCode = typeof body?.bankCode === "string" ? body.bankCode.trim() : "";
  const domain = body?.domain === "live" ? "live" : body?.domain === undefined || body?.domain === "test" ? "test" : null;
  if (!domain) return NextResponse.json({ code: "invalid_domain" }, { status: 400 });
  // Test recipients can never be created from the production site. A test key
  // cannot verify a learner's real bank account and caused confusing failures.
  if (domain === "test" && process.env.NODE_ENV === "production") {
    return NextResponse.json({ code: "test_mode_payout_profiles_unavailable" }, { status: 503 });
  }
  if (domain === "live" && process.env.LEARNING_LIVE_PAYOUT_PROFILE_SETUP_ENABLED !== "true") {
    return NextResponse.json({ code: "live_payout_setup_disabled" }, { status: 503 });
  }
  if (!/^\d{10}$/.test(accountNumber) || !/^[A-Za-z0-9_-]{2,32}$/.test(bankCode)) return NextResponse.json({ code: "invalid_account_details" }, { status: 400 });
  try {
    const resolved = domain === "live"
      ? await resolvePaystackLiveAccount({ accountNumber, bankCode })
      : await resolvePaystackTestAccount({ accountNumber, bankCode });
    const recipient = domain === "live"
      ? await createPaystackLiveTransferRecipient({ accountNumber, bankCode, accountName: resolved.accountName })
      : await createPaystackTestTransferRecipient({ accountNumber, bankCode, accountName: resolved.accountName });
    const rpc = domain === "live" ? "create_learning_instructor_paystack_live_payout_profile" : "create_learning_instructor_paystack_test_payout_profile";
    const { data, error } = await createAdminClient().rpc(rpc, {
      p_instructor_id: auth.user.id,
      p_recipient_code: recipient.recipientCode,
      p_provider_recipient_id: recipient.providerRecipientId,
      p_bank_code: recipient.bankCode,
      p_bank_name: recipient.bankName,
      p_account_name: recipient.accountName,
      p_account_last4: recipient.accountLast4,
      p_actor_user_id: auth.user.id,
    });
    if (error) throw error;
    const profile = (data as ProfileResult[] | null)?.[0];
    if (!profile || profile.provider_domain !== domain || profile.account_last4 !== recipient.accountLast4) throw new Error("Profile was not created safely.");
    return NextResponse.json({ profile: { ...profile, accountNumber: undefined } }, { status: 201 });
  } catch (error) {
    // Provider responses are intentionally not copied to logs; they could
    // contain account-validation details. Keep only a stable diagnostic code.
    console.error("instructor.payout_profile_failed", { userId: auth.user.id, errorType: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ code: "payout_profile_unavailable" }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const auth = await requireApprovedInstructor();
  if ("response" in auth) return auth.response;
  const domain = new URL(request.url).searchParams.get("domain") ?? "test";
  if (domain !== "test" && domain !== "live") return NextResponse.json({ code: "invalid_domain" }, { status: 400 });
  if (domain === "live" && process.env.LEARNING_LIVE_PAYOUT_PROFILE_SETUP_ENABLED !== "true") {
    return NextResponse.json({ code: "live_payout_setup_disabled" }, { status: 503 });
  }
  const rpc = domain === "live" ? "disable_own_learning_instructor_paystack_live_payout_profile" : "disable_own_learning_instructor_paystack_test_payout_profile";
  const { data, error } = await createAdminClient().rpc(rpc, { p_instructor_id: auth.user.id, p_actor_user_id: auth.user.id });
  if (error) return NextResponse.json({ code: "profile_unavailable" }, { status: 503 });
  return NextResponse.json({ status: data === true ? "disabled" : "unchanged" });
}
