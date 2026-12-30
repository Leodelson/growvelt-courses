"use client";

import { useRouter } from "next/navigation";
import { CardActionMenu } from "@/app/components/ui/card-action-menu";
import { ActionButton } from "@/app/components/ui/action-button";
import { ClipboardCheck, CircleX } from "lucide-react";
import { useRef, useEffect, useMemo, useState } from "react";
import type { InstructorLivePayoutBatch, InstructorLivePayoutBatchCandidate, InstructorLivePayoutBatchFinding, InstructorLivePayoutRequest } from "@/app/lib/admin/commercial-operations";
import { withdrawalDuty, nextPaystackNgnWithdrawalGrossMinor, quotePaystackNgnWithdrawal } from "@/app/lib/payments/paystack-ngn-withdrawal-fee";

type Props = {
  candidates: InstructorLivePayoutBatchCandidate[];
  batches: InstructorLivePayoutBatch[];
  findings: InstructorLivePayoutBatchFinding[];
  requests: InstructorLivePayoutRequest[];
  submissionEnabled: boolean;
  otpEnabled: boolean;
  recoveryEnabled: boolean;
};

const ngnFormatter = new Intl.NumberFormat("en-NG", {
  style: "currency", currency: "NGN", minimumFractionDigits: 2,
});
const requestDate = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" });
const money = (minor: number) => ngnFormatter.format(minor / 100);
const date = (value: string) => requestDate.format(new Date(value));

const balanceNotice = (required?: number) => required
  ? "No transfer started. The available Paystack balance is below the required " + money(required) + "."
  : "No transfer started. Growvelt could not read the Paystack balance. Check the connection before retrying.";

type Summary = { gross: number; fee: number };
function PayoutSummary({ gross, fee }: Summary) {
  const duty = withdrawalDuty(fee);
  return <dl className="withdrawal-summary">
    <div><dt>Gross amount</dt><dd>{money(gross)}</dd></div>
    <div><dt>Transfer fee</dt><dd>{money(fee - duty)}</dd></div>
    <div><dt>Stamp duty</dt><dd>{money(duty)}</dd></div>
    <div><dt>Bank payout</dt><dd>{money(Math.max(0, gross - fee))}</dd></div>
  </dl>;
}

type Confirmation = Summary & { title: string; detail: string; action: string; recipient: string; resolve: (ok: boolean) => void };

type BatchAction = "submit" | "otp" | "recover";

export function CommercialLivePayoutBatchControl({ candidates, batches, findings, requests, submissionEnabled, otpEnabled, recoveryEnabled }: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  useEffect(() => {
    if (confirmation) dialog.current?.showModal();
  }, [confirmation]);
  function finishConfirmation(ok: boolean) {
    dialog.current?.close();
    setConfirmation(null);
    confirmation?.resolve(ok);
  }
  function ask(details: Omit<Confirmation, "resolve">) {
    return new Promise<boolean>(resolve => setConfirmation({ ...details, resolve }));
  }
  const [selected, setSelected] = useState<number[]>([]);
  const [amountConfirmation, setAmountConfirmation] = useState("");
  const [selectedRequestId, setSelectedRequestId] = useState("");
  const [otp, setOtp] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ key: string; text: string; error?: boolean } | null>(null);

  const groups = useMemo(() => {
    const result = new Map<string, InstructorLivePayoutBatchCandidate[]>();
    for (const candidate of candidates) {
      const key = `${candidate.instructor_id}:${candidate.payout_profile_id}`;
      result.set(key, [...(result.get(key) ?? []), candidate]);
    }
    return [...result.entries()];
  }, [candidates]);
  const selectedCandidates = candidates.filter(candidate => selected.includes(candidate.earning_id));
  const selectedAmount = selectedCandidates.reduce((sum, candidate) => sum + candidate.amount_minor, 0);

  const nextEligibleGross = nextPaystackNgnWithdrawalGrossMinor(selectedAmount);
  const selectedIdentity = selectedCandidates[0];
  const oneRecipient = selectedCandidates.length > 0 && selectedCandidates.every(candidate =>
    candidate.instructor_id === selectedIdentity?.instructor_id && candidate.payout_profile_id === selectedIdentity.payout_profile_id);
  const pendingRequestsForInstructor = selectedIdentity ? requests.filter(request => request.instructor_id === selectedIdentity.instructor_id && request.status === "pending") : [];
  const selectedRequest = requests.find(request => String(request.request_id) === selectedRequestId) ?? null;
  const selectedRequestMatches = Boolean(selectedRequest && selectedIdentity
    && selectedRequest.status === "pending"
    && selectedRequest.instructor_id === selectedIdentity.instructor_id
    && selectedRequest.payout_profile_id === selectedIdentity.payout_profile_id
    && selectedAmount === selectedRequest.requested_amount_minor);
  const selectedQuote = selectedRequestMatches && selectedRequest
    ? { transferFeeMinor: selectedRequest.transfer_fee_minor, bankAmountMinor: selectedAmount - selectedRequest.transfer_fee_minor }
    : quotePaystackNgnWithdrawal(selectedAmount);
  const requestLinkValid = pendingRequestsForInstructor.length === 0
    ? selectedRequestId === ""
    : selectedRequestMatches;
  const typed = amountConfirmation.trim();
  const exactAmount = /^\d+(?:\.\d{1,2})?$/.test(typed)
    && Number(typed.split(".")[0]) * 100 + Number((typed.split(".")[1] ?? "").padEnd(2, "0")) === selectedAmount;
  const approvalReady = oneRecipient && requestLinkValid && selectedCandidates.length <= 100 && selectedAmount >= 10000 && Boolean(selectedQuote)
    && exactAmount && busy === null;

  function toggle(earningId: number, checked: boolean) {
    setNotice(null);
    setSelected(current => checked
      ? current.includes(earningId) ? current : [...current, earningId]
      : current.filter(id => id !== earningId));
    setAmountConfirmation("");
  }

  async function approve() {
    if (!approvalReady || !selectedIdentity) return;
    const amount = selectedAmount;
    if (!selectedQuote || !await ask({
      title: submissionEnabled ? "Approve and send this payout?" : "Reserve selected earnings?", action: submissionEnabled ? "Approve and send" : "Confirm reservation",
      recipient: [selectedIdentity.instructor_name, selectedIdentity.bank_name, "ending " + selectedIdentity.account_last4].join(" · "),
      gross: amount, fee: selectedQuote.transferFeeMinor,
      detail: submissionEnabled ? "Confirm the bank details and net amount. Approval submits a real transfer to Paystack." : "This reserves " + selectedCandidates.length + " earnings and does not initiate a provider transfer."
    })) return;
    setBusy("approve");
    setNotice(null);
    try {
      const response = await fetch("/api/admin/commercial/payout-batches/approve", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructorId: selectedIdentity.instructor_id,
          payoutProfileId: selectedIdentity.payout_profile_id,
          earningIds: selectedCandidates.map(candidate => candidate.earning_id),
          ...(selectedRequestId ? { requestId: Number(selectedRequestId) } : {}),
          sendAfterApproval: submissionEnabled, confirmedAmountMinor: amount, idempotencyKey: `batch:approve:${crypto.randomUUID()}` }),
      });
      const result = await response.json().catch(() => null) as { batch_reference?: string; requiredMinor?: number; status?: string } | null;
      if (!response.ok || !result?.batch_reference) throw new Error("The batch could not be approved. Refresh and review the latest eligibility.");
      setSelected([]);
      setAmountConfirmation("");
      setSelectedRequestId("");
      setNotice({ key: "approve", text: result.status === "balance_check_failed" ? "Approved. " + balanceNotice(result.requiredMinor) : submissionEnabled ? (result.status === "otp" ? "Approved. Paystack requires a transfer code in Approved batches." : result.status === "pending" ? "Processing. Awaiting confirmation from Paystack." : "Approved. Check the transfer status in Approved batches before retrying.") : `${result.batch_reference} is approved and its earnings are reserved. No transfer was initiated.` });
      router.refresh();
    } catch (error) {
      setNotice({ key: "approve", text: error instanceof Error ? error.message : "Batch approval requires review.", error: true });
    } finally { setBusy(null); }
  }

  async function runBatchAction(batch: InstructorLivePayoutBatch, action: BatchAction) {
    const key = `${action}:${batch.batch_id}`;
    if (busy) return;
    const otpValue = otp[batch.batch_id] ?? "";
    if (action === "otp" && !/^\d{6}$/.test(otpValue)) return;
    if (!await ask({
      title: action === "recover" ? "Check transfer status?" : action === "otp" ? "Confirm transfer code?" : "Send a live transfer?",
      action: action === "recover" ? "Check status" : action === "otp" ? "Confirm code" : "Send transfer",
      detail: action === "recover" ? "Check the existing transfer with Paystack." : "This can send real money. Check the recipient and bank payout before continuing.",
      gross: batch.amount_minor, fee: batch.transfer_fee_minor,
      recipient: [batch.batch_reference, batch.account_name, batch.bank_name, "ending " + batch.account_last4].join(" · ")
    })) {
      if (action === "otp") setOtp(current => ({ ...current, [batch.batch_id]: "" }));
      return;
    }
    setBusy(key);
    setNotice(null);
    try {
      const endpoint = action === "submit" ? "/api/admin/commercial/payout-batches/submit-live"
        : action === "otp" ? "/api/admin/commercial/payout-batches/finalize-live-otp"
          : "/api/admin/commercial/payout-batches/recover-live";
      const body = action === "submit"
        ? { batchId: batch.batch_id, idempotencyKey: `batch:submit:${crypto.randomUUID()}` }
        : action === "otp" ? { attemptId: batch.attempt_id, otp: otpValue }
          : { attemptId: batch.attempt_id };
      if (action === "otp") setOtp(current => ({ ...current, [batch.batch_id]: "" }));
      const response = await fetch(endpoint, { method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => null) as { status?: string; code?: string; requiredMinor?: number; receiptEmail?: string } | null;
      if (!response.ok && result?.code === "live_batch_balance_preflight_failed") {
        throw new Error(balanceNotice(result?.requiredMinor));
      }
      if (!response.ok) throw new Error("The request needs review. Verify the batch reference before retrying.");
      const text = action === "recover" ? result?.status === "succeeded"
        ? result.receiptEmail === "sent" ? "Paystack confirmed the payout. A receipt email was sent to the instructor."
          : "Paystack confirmed the payout. The receipt email still needs attention."
        : `Provider status check recorded: ${result?.status ?? "review required"}.`
        : action === "otp" ? "OTP response recorded. Wait for the provider outcome; do not submit another OTP."
          : result?.status === "verification_required"
            ? "This attempt already exists and was not re-submitted. Verify its reference before any action."
            : `Transfer request recorded (${result?.status ?? "pending"}). This is not proof of bank settlement.`;
      setNotice({ key, text });
      router.refresh();
    } catch (error) {
      setNotice({ key, text: error instanceof Error ? error.message : "The operation needs review.", error: true });
    } finally { setBusy(null); }
  }

  async function declineRequest(request: InstructorLivePayoutRequest) {
    if (busy) return;
    if (!await ask({
      title: "Decline withdrawal?", action: "Decline request",
      recipient: [request.request_reference, request.instructor_name, request.bank_name, "ending " + request.account_last4].join(" · "),
      gross: request.requested_amount_minor, fee: request.transfer_fee_minor,
      detail: "The instructor keeps their available earnings. No money will be sent."
    })) return;
    const key = `decline:${request.request_id}`;
    setBusy(key);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/commercial/payout-requests/decline", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: request.request_id }),
      });
      if (!response.ok) throw new Error("This request could not be declined. Refresh and check its status.");
      setNotice({ key, text: `${request.request_reference} was declined. The earnings remain in the instructor ledger.` });
      router.refresh();
    } catch (error) {
      setNotice({ key, text: error instanceof Error ? error.message : "The request needs review.", error: true });
    } finally { setBusy(null); }
  }

  return <div className="commercial-live-payout-batch-workspace">
    {confirmation && <dialog className="withdrawal-dialog" ref={dialog} aria-labelledby="withdrawal-confirm-title"
      onCancel={event => { event.preventDefault(); finishConfirmation(false); }}>
      <h3 id="withdrawal-confirm-title">{confirmation.title}</h3>
      <p>{confirmation.recipient}</p>
      <PayoutSummary gross={confirmation.gross} fee={confirmation.fee} />
      <p>{confirmation.detail}</p>
      <footer>
        <button type="button" className="button" onClick={() => finishConfirmation(false)}>Cancel</button>
        <button type="button" className="button button-primary" onClick={() => finishConfirmation(true)}>{confirmation.action}</button>
      </footer>
    </dialog>}
    <section className="commercial-live-payout-batch-panel" aria-labelledby="live-payout-requests-title">
      <header><p className="eyebrow">Step 1</p><h3 id="live-payout-requests-title">Withdrawal requests</h3>
        <p>Open the three-dot menu and choose Review request to match available earnings. No money moves during review.</p></header>
      {requests.length ? <div className="commercial-live-payout-batch-groups">{requests.map(request => <article className="commercial-live-payout-batch-history" key={request.request_id}>
        <div><strong>{request.instructor_name ?? "Instructor"}</strong><span>{request.instructor_email ?? "Email unavailable"}</span><span>{request.request_reference} · {date(request.requested_at)}</span><span>{request.bank_name} · {request.account_name} · ending {request.account_last4}</span></div>
          <PayoutSummary gross={request.requested_amount_minor} fee={request.transfer_fee_minor} />
        <div className="withdrawal-tools"><span className={`admin-status is-${request.status}`}>{request.status.replaceAll("_", " ")}</span>
          {request.batch_reference && <span>{ `${request.batch_reference} · ${money(Number(request.batch_amount_minor ?? 0))} · ${request.batch_status?.replaceAll("_", " ")}`}</span>}
          {request.status === "pending" && <CardActionMenu label={"Actions for " + request.request_reference}>
          <button type="button" disabled={busy !== null} onClick={() => {
            const rows = candidates.filter(row => row.instructor_id === request.instructor_id && row.payout_profile_id === request.payout_profile_id);
            const matches = rows.length > 0 && rows.length <= 100 && rows.reduce((sum,row) => sum + row.amount_minor,0) === request.requested_amount_minor;
            setSelected(matches ? rows.map(row => row.earning_id) : []);
            setSelectedRequestId(String(request.request_id));
            setAmountConfirmation("");
            setNotice(matches ? null : {key:"approve", error:true, text: rows.length ? "The available total differs. Select earnings matching the exact request below." : "No eligible earnings match this bank destination. Check the payout profile before proceeding."});
            document.getElementById("live-batch-candidates-title")?.focus();
          }}><ClipboardCheck size={17} aria-hidden="true" /> Review request</button>
          <button type="button" className="is-danger" onClick={() => declineRequest(request)} disabled={busy !== null}><CircleX size={17} aria-hidden="true" />{busy === `decline:${request.request_id}` ? "Declining…" : "Decline request"}</button></CardActionMenu>}
        </div>
      </article>)}</div> : <p className="admin-empty-copy">There are no instructor withdrawal requests.</p>}
      {notice?.key.startsWith("decline:") && <p className={`commercial-release-result${notice.error ? " is-error" : ""}`} role="status">{notice.text}</p>}
    </section>

    <section className="commercial-live-payout-batch-panel" aria-labelledby="live-batch-candidates-title">
      <header><p className="eyebrow">Step 2</p><h3 tabIndex={-1} id="live-batch-candidates-title">Select eligible earnings</h3>
        <p>Choose one instructor and recipient. Minimum batch: ₦100 gross. Paystack’s transfer fee and applicable stamp duty are deducted from the instructor’s earnings. Review the bank payout before confirming.</p></header>
      {selectedRequest && <p role="status">Reviewing {selectedRequest.instructor_name} · {money(selectedRequest.requested_amount_minor)} · {selectedRequest.bank_name} ending {selectedRequest.account_last4} <button type="button" className="button" disabled={busy !== null} onClick={() => {setSelected([]); setSelectedRequestId(""); setAmountConfirmation(""); setNotice(null);}}>Clear selection</button></p>}
      {groups.length ? <div className="commercial-live-payout-batch-groups">{groups.filter(([, rows]) => !selectedRequest || (rows[0].instructor_id === selectedRequest.instructor_id && rows[0].payout_profile_id === selectedRequest.payout_profile_id)).map(([groupKey, rows]) => {
        const first = rows[0];
        const count = selected.filter(id => rows.some(row => row.earning_id === id)).length;
        return <section className="commercial-live-payout-batch-group" key={groupKey}>
          <div className="commercial-live-payout-batch-recipient">
            <div><strong>{first.instructor_name ?? "Instructor"}</strong><span>{first.instructor_email ?? "Email unavailable"}</span></div>
            <div><strong>{first.bank_name}</strong><span>{first.account_name} · account ending {first.account_last4}</span></div>
            <span>{count} selected · available total {money(first.eligible_total_minor)}</span>
          </div>
          <div className="commercial-live-payout-batch-earnings">{rows.map(row => <label key={row.earning_id}>
            <input type="checkbox" checked={selected.includes(row.earning_id)} onChange={event => toggle(row.earning_id, event.target.checked)} disabled={busy !== null} />
            <span><strong>{row.course_title}</strong><small>{row.order_reference}</small></span>
            <strong>{money(row.amount_minor)}</strong>
          </label>)}</div>
        </section>;
      })}</div> : <p className="admin-empty-copy">No batch is ready yet. Available earnings for one instructor must reach ₦100.</p>}
      {selected.length > 0 && <div className="commercial-live-payout-batch-confirmation">
        <p><strong>Selected total: {money(selectedAmount)}</strong> · {selected.length} earnings</p>
        {!oneRecipient && <p className="commercial-release-result is-error">Select earnings for only one instructor and recipient at a time.</p>}
        {selectedCandidates.length > 100 && <p className="commercial-release-result is-error">A single batch can contain at most 100 earnings.</p>}
        {selectedAmount < 10000 && <p>The selected amount must reach NGN 100 before approval.</p>}
        {selectedAmount >= 10000 && !selectedQuote && <p>This total falls between Paystack fee levels. Reach {money(nextEligibleGross)} before approving.</p>}
        {selectedIdentity && pendingRequestsForInstructor.length > 0 && <label>Link to withdrawal request
          <select value={selectedRequestId} onChange={event => {setSelectedRequestId(event.target.value); setAmountConfirmation("");}} disabled={busy !== null}>
            <option value="">Choose the instructor’s pending request</option>
            {pendingRequestsForInstructor.filter(request => request.payout_profile_id === selectedIdentity.payout_profile_id).map(request => <option key={request.request_id} value={request.request_id}>
              {request.request_reference} · {money(request.requested_amount_minor)} gross
            </option>)}
          </select>
        </label>}
        {selectedRequestId && !selectedRequestMatches && <p className="commercial-release-result is-error">The selected batch must use this request’s instructor, bank destination and exact requested amount.</p>}
        {selectedIdentity && pendingRequestsForInstructor.length > 0 && pendingRequestsForInstructor.every(request => request.payout_profile_id !== selectedIdentity.payout_profile_id) && <p className="commercial-release-result is-error">This instructor has an open request for a different payout destination. Review it before creating a batch.</p>}
        {selectedQuote && oneRecipient && requestLinkValid && <PayoutSummary gross={selectedAmount} fee={selectedQuote.transferFeeMinor} />}
        <label>Confirm the gross amount in naira ({(selectedAmount / 100).toFixed(2)}) to approve
          <input inputMode="decimal" autoComplete="off" value={amountConfirmation} onChange={event => setAmountConfirmation(event.target.value)} disabled={busy !== null} />
        </label>
        <p role="status">{!requestLinkValid ? "Link the matching pending request before approval." : !exactAmount ? "Enter the selected total above, without commas or the currency symbol." : approvalReady ? "Ready for confirmation. Review the net amount and recipient." : ""}</p>
        <button type="button" className="button button-primary" onClick={approve} disabled={!approvalReady}>
          {busy === "approve" ? "Approving…" : submissionEnabled ? "Approve and send payout" : "Approve and reserve selected earnings"}
        </button>
      </div>}
      {notice?.key === "approve" && <p className={`commercial-release-result${notice.error ? " is-error" : ""}`} role="status">{notice.text}</p>}
    </section>

    <section className="commercial-live-payout-batch-panel" aria-labelledby="live-batch-history-title">
      <header><p className="eyebrow">Step 3</p><h3 id="live-batch-history-title">Approved batches</h3>
        <p>{submissionEnabled
          ? "Approval submits one transfer to Paystack. A batch remains pending until Paystack confirms settlement."
          : "Approval reserves earnings only. Live transfer submission is disabled."}</p></header>
      {batches.length ? <div className="commercial-live-payout-batch-groups">{batches.map(batch => {
        const allowSubmit = submissionEnabled && ["assembled", "failed"].includes(batch.status);
        const allowOtp = otpEnabled && batch.attempt_id !== null && batch.attempt_status === "pending" && batch.provider_status === "otp";
        const allowRecover = recoveryEnabled && batch.attempt_id !== null && ["pending", "recovery_required", "financially_blocked"].includes(batch.attempt_status ?? "");
        const displayStatus = batch.status === "assembled" ? "approved · awaiting transfer" : batch.status.replaceAll("_", " ");
        return <article className="commercial-live-payout-batch-history" key={batch.batch_id}>
          <div><strong>{batch.instructor_name ?? "Instructor"}</strong><span>{batch.batch_reference} · {batch.member_count} earnings</span><span>Approved {date(batch.assembled_at)}</span></div>
          <div><PayoutSummary gross={batch.amount_minor} fee={batch.transfer_fee_minor} /><span>{batch.bank_name} · {batch.account_name} · account ending {batch.account_last4}</span></div>
          <div><span className={`admin-status is-${batch.status}`}>{displayStatus}</span><span>{batch.attempt_reference ? `${batch.attempt_reference} · ${batch.attempt_status}${batch.provider_status ? ` · provider ${batch.provider_status}` : ""}` : "No provider transfer submitted"}</span>{batch.attempted_at && <span>Last attempt {date(batch.attempted_at)}</span>}{batch.provider_transfer_code && <span>Provider transfer code {batch.provider_transfer_code}</span>}</div>
          {allowSubmit && <div className="commercial-live-payout-batch-actions">
            <ActionButton type="button" className="button button-primary" onClick={() => runBatchAction(batch, "submit")} isPending={busy === `submit:${batch.batch_id}`} pendingLabel="Sending payout…" disabled={busy !== null}>Send payout</ActionButton>
          </div>}
          {allowOtp && <div className="commercial-live-payout-batch-actions">
            <label>Transfer confirmation code
              <input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={otp[batch.batch_id] ?? ""} onChange={event => setOtp(current => ({ ...current, [batch.batch_id]: event.target.value.replace(/\D/g, "").slice(0, 6) }))} disabled={busy !== null} />
            </label>
            <button type="button" className="button button-primary" onClick={() => runBatchAction(batch, "otp")} disabled={busy !== null || !/^\d{6}$/.test(otp[batch.batch_id] ?? "")}>{busy === `otp:${batch.batch_id}` ? "Confirming…" : "Confirm transfer code"}</button>
          </div>}
          {allowRecover && <button type="button" className="button" onClick={() => runBatchAction(batch, "recover")} disabled={busy !== null}>{busy === `recover:${batch.batch_id}` ? "Checking…" : "Verify provider status"}</button>}
          {notice?.key.endsWith(`:${batch.batch_id}`) && <p className={`commercial-release-result${notice.error ? " is-error" : ""}`} role="status">{notice.text}</p>}
        </article>;
      })}</div> : <p className="admin-empty-copy">No Live payout batches have been approved.</p>}
    </section>

    <section className="commercial-live-payout-batch-panel" aria-labelledby="live-batch-findings-title">
      <header><p className="eyebrow">Follow-up</p><h3 id="live-batch-findings-title">Issues requiring review</h3></header>
      {findings.length ? <div className="commercial-live-payout-batch-groups">{findings.map(finding => <article className="commercial-live-payout-batch-history" key={finding.finding_id}>
        <div><strong>{finding.finding_type.replaceAll("_", " ")}</strong><span>{finding.attempt_reference ?? "No matched transfer attempt"}</span></div>
        <div><span>{finding.detail}</span></div>
        <div><span className={`admin-status is-${finding.status}`}>{finding.status}</span><span>Recorded {date(finding.created_at)}</span></div>
      </article>)}</div> : <p className="admin-empty-copy">No Live payout batch findings.</p>}
    </section>
  </div>;
}
