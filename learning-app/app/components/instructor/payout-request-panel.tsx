"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { InstructorPayoutRequest, InstructorPayoutRequestState } from "@/app/lib/instructor/earnings";
import { withdrawalDuty, withdrawalCharges, nextPaystackNgnWithdrawalGrossMinor, quotePaystackNgnWithdrawal } from "@/app/lib/payments/paystack-ngn-withdrawal-fee";
import styles from "@/app/dashboard/instructor/earnings/earnings.module.css";

type Props = {
  state: InstructorPayoutRequestState | null;
  requests: InstructorPayoutRequest[];
  enabled: boolean;
};

const money = (minor: number) => new Intl.NumberFormat("en-NG", {
  style: "currency", currency: "NGN", minimumFractionDigits: 2,
}).format(Number(minor || 0) / 100);
const date = (value: string) => new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium", timeStyle: "short",
}).format(new Date(value));

const statusLabels: Record<NonNullable<InstructorPayoutRequestState["open_request_status"]>, string> = {
  pending: "Awaiting review",
  approved: "Approved · awaiting transfer",
  processing: "Transfer processing",
  paid: "Paid",
  needs_review: "Needs administrator review",
  declined: "Declined",
  cancelled: "Cancelled",
};

export function PayoutRequestPanel({ state, requests, enabled }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<"request" | number | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const dialog = useRef<HTMLDialogElement>(null);

  async function submitRequest(confirmed = false) {
    if (!enabled || busy !== null) return;
    if (eligibleAmount < minimum) {
      setNotice({ text: `Your eligible earnings are ${money(eligibleAmount)}. You need at least ${money(minimum)} in eligible earnings before you can request a withdrawal.`, error: true });
      return;
    }
    if (!state?.payout_profile_id) {
      setNotice({ text: "Add and verify your Paystack Live bank destination before requesting a withdrawal.", error: true });
      return;
    }
    if (!quote || openRequest) return;
    if (!confirmed) {
      dialog.current?.showModal();
      return;
    }
    dialog.current?.close();
    setBusy("request");
    setNotice(null);
    try {
      const response = await fetch("/api/instructor/payout-requests", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gross: eligibleAmount, fee: quote.transferFeeMinor, profile: state.payout_profile_id, idempotencyKey: `withdrawal-request:${crypto.randomUUID()}` }),
      });
      const result = await response.json().catch(() => null) as { code?: string; request?: { request_reference?: string } } | null;
      if (!response.ok) {
        if (result?.code === "quote_changed") throw new Error("Your withdrawal details changed. Refresh and check the amount and bank before trying again.");
        const message = result?.code === "minimum_not_met"
          ? "Your eligible earnings have not reached ₦100 yet."
          : result?.code === "fee_tier_gap"
            ? "This total falls between Paystack transfer fee levels. Keep earning until your eligible total reaches the next fee level."
          : result?.code === "live_destination_required"
            ? "Add and verify a Live payout destination before requesting a withdrawal."
            : result?.code === "request_already_open"
              ? "You already have a request being reviewed or processed."
              : "The request could not be submitted. Refresh and review your payout details.";
        throw new Error(message);
      }
      setNotice({ text: `${result?.request?.request_reference ?? "Withdrawal request"} was sent for administrator review. It has not been paid yet.` });
      router.refresh();
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "The request could not be submitted.", error: true });
    } finally {
      setBusy(null);
    }
  }

  async function cancelRequest(requestId: number) {
    if (busy !== null) return;
    setBusy(requestId);
    setNotice(null);
    try {
      const response = await fetch("/api/instructor/payout-requests", {
        method: "DELETE", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId }),
      });
      const result = await response.json().catch(() => null) as { code?: string } | null;
      if (!response.ok) throw new Error(result?.code === "request_cannot_be_cancelled"
        ? "This request has already moved into payout processing and can no longer be cancelled here."
        : "The request could not be cancelled. Refresh and try again.");
      setNotice({ text: "Your pending request was cancelled. No earnings were reserved or transferred." });
      router.refresh();
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "The request could not be cancelled.", error: true });
    } finally {
      setBusy(null);
    }
  }

  const eligibleAmount = Number(state?.eligible_amount_minor ?? 0);
  const minimum = Number(state?.minimum_amount_minor ?? 10_000);
  const quote = quotePaystackNgnWithdrawal(eligibleAmount);
  const nextEligibleGross = nextPaystackNgnWithdrawalGrossMinor(eligibleAmount);
  const openRequest = state?.open_request_id ? state : null;

  return <section className={styles.payoutRequests} aria-labelledby="payout-requests-title">
    <header><div><p className="eyebrow">Instructor payouts</p><h2 id="payout-requests-title">Request a withdrawal</h2>
      <p>Growvelt reviews your request before sending money.</p></div>
      <div className={styles.payoutBalance}><span>Eligible now</span><strong>{money(eligibleAmount)}</strong></div>
    </header>

    {!openRequest && (quote ? <p className={styles.payoutDestination}>{withdrawalCharges(quote.transferFeeMinor)} · estimated bank payout: {money(quote.bankAmountMinor)}</p>
      : eligibleAmount >= minimum && <p className={styles.payoutDestination}>This total is between Paystack fee levels. The next eligible total is {money(nextEligibleGross)}.</p>)}

    {!state?.payout_profile_id ? <div className={styles.payoutRequestNotice}>
      <p>Add and verify a Live bank destination before requesting a withdrawal.</p>
      <Link href="/dashboard/instructor/payout-profile">Manage payout destination</Link>
    </div> : <p className={styles.payoutDestination}>Destination: {state.bank_name} · {state.account_name} · account ending {state.account_last4}</p>}

    {openRequest ? <article className={styles.payoutOpenRequest}>
      <div><p className="eyebrow">Current request · {openRequest.open_request_reference}</p>
        <h3>{statusLabels[openRequest.open_request_status ?? "pending"]}</h3>
        <p>Requested gross {money(Number(openRequest.open_request_amount_minor ?? 0))} on {openRequest.open_request_at ? date(openRequest.open_request_at) : "—"}.</p>
        {openRequest.linked_batch_reference && <p>{openRequest.linked_batch_reference} · {money(Number(openRequest.linked_batch_amount_minor ?? 0))} batch · {openRequest.linked_batch_status?.replaceAll("_", " ")}</p>}
        {openRequest.open_request_status === "approved" && <p>The earnings are reserved for payout, but the transfer has not been confirmed as paid.</p>}
        {openRequest.open_request_status === "needs_review" && <p>Please wait for the administrator to resolve the provider status. Do not submit another request.</p>}
      </div>
      {openRequest.open_request_status === "pending" && <button type="button" className="button" onClick={() => cancelRequest(Number(openRequest.open_request_id))} disabled={busy !== null}>
        {busy === openRequest.open_request_id ? "Cancelling…" : "Cancel request"}
      </button>}
    </article> : <div className={styles.payoutRequestAction}>
      {!enabled
        ? <p>Withdrawal requests are temporarily unavailable. Your eligible earnings remain recorded.</p>
        : <p>Minimum withdrawal is {money(minimum)}.</p>}
      <button type="button" className="button button-primary" onClick={() => submitRequest()} disabled={busy !== null || !enabled || !quote || !state?.payout_profile_id}>
        {busy === "request" ? "Sending request…" : "Request withdrawal"}
      </button>
    </div>}

    {!openRequest && quote && state?.payout_profile_id && <dialog ref={dialog} className={styles.withdrawalDialog} aria-labelledby="withdrawal-review-title">
      <h3 id="withdrawal-review-title">Review withdrawal</h3>
      <p>{state.bank_name} · {state.account_name} · ending {state.account_last4}</p>
      <dl>
        <div><dt>Gross amount</dt><dd>{money(eligibleAmount)}</dd></div>
        <div><dt>Transfer fee</dt><dd>{money(quote.transferFeeMinor - withdrawalDuty(quote.transferFeeMinor))}</dd></div>
        <div><dt>Stamp duty</dt><dd>{money(withdrawalDuty(quote.transferFeeMinor))}</dd></div>
        <div><dt>Bank payout</dt><dd>{money(quote.bankAmountMinor)}</dd></div>
      </dl>
      <p>Withdraw submits this request for admin approval.</p>
      <footer>
        <button type="button" className="button" onClick={() => dialog.current?.close()}>Cancel</button>
        <button type="button" className="button button-primary" disabled={busy !== null || !enabled} onClick={() => submitRequest(true)}>Withdraw</button>
      </footer>
    </dialog>}

    {notice && <p className={`${styles.payoutRequestResult}${notice.error ? ` ${styles.isError}` : ""}`} role="status">{notice.text}</p>}

    {requests.length > 0 && <div className={styles.payoutRequestHistory}>
      <h3>Withdrawal request history</h3>
      <ul>{requests.map(request => <li key={request.request_id}>
        <span><strong>{request.request_reference}</strong><small>{date(request.requested_at)} · {request.bank_name} · ending {request.account_last4}</small></span>
        <span className={styles.payoutHistoryStatus}><strong>{statusLabels[request.status ?? "pending"]}</strong>
          <small>{request.batch_reference && request.batch_reference + " · "}<WithdrawalAmount request={request} /></small>
          <small>{withdrawalCharges(request.transfer_fee_minor)} · bank payout {money(Math.max(0, (request.batch_amount_minor ?? request.requested_amount_minor) - request.transfer_fee_minor))}</small></span>
      </li>)}</ul>
    </div>}
  </section>;
}

function WithdrawalAmount({ request }: { request: InstructorPayoutRequest }) {
  const amount = Number(request.batch_amount_minor ?? request.requested_amount_minor);
  if (request.status !== "paid" || !amount) return money(amount);
  return <span className={styles.withdrawalDebit}>{money(-Math.abs(amount))}</span>;
}
