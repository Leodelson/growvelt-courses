import { createClient } from "@/app/lib/supabase/server";

export type InstructorEarning = {
  earning_id: number;
  allocation_id: number;
  order_id: number;
  order_reference: string;
  course_id: number | null;
  course_title: string;
  order_paid_at: string | null;
  gross_amount_minor: number;
  platform_commission_minor: number;
  instructor_gross_minor: number;
  currency: "NGN" | "USD";
  earning_status: "held" | "available" | "reserved" | "paid" | "reversed" | "recoverable";
  available_at: string;
  released_at: string | null;
  reversed_at: string | null;
  recoverable_amount_minor: number;
  hold_reason: string | null;
  commercial_terms_version: string;
  allocated_at: string;
};

export type InstructorEarningEvent = {
  event_id: number;
  earning_id: number;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  occurred_at: string;
};

export type InstructorPayoutRequestState = {
  eligible_amount_minor: number;
  eligible_earning_count: number;
  minimum_amount_minor: number;
  payout_profile_id: number | null;
  bank_name: string | null;
  account_name: string | null;
  account_last4: string | null;
  open_request_id: number | null;
  open_request_reference: string | null;
  open_request_amount_minor: number | null;
  open_request_status: "pending" | "approved" | "processing" | "paid" | "needs_review" | "declined" | "cancelled" | null;
  open_request_at: string | null;
  linked_batch_reference: string | null;
  linked_batch_amount_minor: number | null;
  linked_batch_status: string | null;
};

export type InstructorPayoutRequest = {
  request_id: number;
  request_reference: string;
  requested_amount_minor: number;
  transfer_fee_minor: number;
  currency: "NGN";
  status: InstructorPayoutRequestState["open_request_status"];
  requested_at: string;
  batch_reference: string | null;
  batch_amount_minor: number | null;
  batch_status: string | null;
  account_last4: string;
  bank_name: string;
};

export async function getOwnInstructorEarnings() {
  const supabase = await createClient();
  const [earningsResult, eventsResult] = await Promise.all([
    supabase.rpc("get_own_learning_instructor_earnings"),
    supabase.rpc("list_own_learning_instructor_earning_events"),
  ]);
  if (earningsResult.error || eventsResult.error) throw new Error("Unable to load Instructor earnings.");
  return {
    earnings: (earningsResult.data ?? []) as InstructorEarning[],
    events: (eventsResult.data ?? []) as InstructorEarningEvent[],
  };
}

export async function getOwnInstructorPayoutRequests() {
  const supabase = await createClient();
  const [stateResult, requestsResult] = await Promise.all([
    supabase.rpc("get_own_learning_live_payout_request_state"),
    supabase.rpc("list_own_learning_live_payout_requests_with_fee", { p_limit: 20 }),
  ]);
  if (stateResult.error || requestsResult.error) throw new Error("Unable to load instructor payout requests.");
  return {
    state: ((stateResult.data ?? [])[0] ?? null) as InstructorPayoutRequestState | null,
    requests: (requestsResult.data ?? []) as InstructorPayoutRequest[],
  };
}
