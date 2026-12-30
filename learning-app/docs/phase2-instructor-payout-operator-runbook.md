# Learning instructor Live payout operator runbook

This runbook covers instructor Live payout batches in Growvelt. Production
settings and code can be at different release stages. Never use a real
transfer as a test, and do not retry an uncertain provider attempt.

## Current release state

- Production branch: `codex/learning-production-git-release`.
- The payout batch UI is deployed in Learning production. The owner confirmed
  the UI check.
- `LEARNING_LIVE_PAYOUT_PROFILE_SETUP_ENABLED` and
  `LEARNING_LIVE_PAYOUT_BATCH_APPROVAL_ENABLED` are enabled.
- `LEARNING_LIVE_PAYOUT_BATCH_SUBMISSION_ENABLED` is enabled. The OTP and
  reconciliation settings are absent/disabled.
- The current local candidate removes the required batch-reference text entry
  and keeps a Growvelt confirmation dialog and sending spinner. This UI change
  has not been deployed. The candidate also adds a receipt email and an
  database constraint extension. Hosted history and the current constraint
  confirm the receipt type was added in the isolated release. Isolate this change from older migrations.
- Do not submit a payout until the receipt migration is confirmed/applied, the
  Worker release is verified, and reconciliation is enabled. Submission alone
  can send funds without a reliable settlement update or receipt.
- The Learning production Supabase migrations page was checked on 27 November
  2026. That historical check showed the payout profile, eligibility, batch
  identity, approval, submission/OTP, reconciliation, batch listing, refund
  foundation, and fee-inclusive refund migrations applied. It predates the
  receipt migration and does not confirm the current migration ledger.
- The owner directed that the ready refund gates be live; both
  `PAYMENTS_REFUNDS_ENABLED` and `PAYMENTS_LIVE_REFUNDS_ENABLED` are enabled.
  This is flag approval only: it does not submit a refund or authorize using a
  real refund as a test. Refund initiation remains an active-admin action with
  same-origin validation, exact order-reference confirmation, and an
  idempotency claim.
- `PAYSTACK_LIVE_SECRET_KEY` is a server-only binding; never print, copy into
  logs, or add it to Git.
- The daily Learning Worker schedules are `0 4 * * *` for earnings release
  and `10 4 * * *` for admin submission alerts. Earnings release only moves
  eligible earnings to available status; it does not submit bank transfers.
- No instructor transfer was sent during this review.
- On 8 December 2026, Growvelt Learning’s Paystack preferences showed
  **Confirm transfers before sending** and **Send OTP via email** enabled.
  The live and test approval URL fields were disabled and empty. The check
  verified account settings only. Live OTP delivery and transfer settlement
  still require verification during the first approved payout.
- No refund has been submitted by this review. Refund flags are not payout
  switches. Keep the submission setting as-is, but do not use it until
  reconciliation and the receipt path are ready.

## Preconditions before enabling a transfer

1. Confirm the selected Cloudflare Worker is `growvelt-learning-production`
   and the selected Paystack integration is Growvelt Learning Live.
2. Confirm the payout migration ledger is current and there are no migration
   mismatches. Do not manually edit production financial rows.
3. Confirm Paystack Live transfers and OTP delivery are enabled for the correct
   merchant. Confirm an authorized operator can receive and securely enter the
   provider OTP. Paystack issues the code used by `finalize_transfer`. A
   Growvelt email template cannot issue that code. Keep Paystack OTP as the
   approval method for the initial rollout.
4. Review open payout batches and findings. Resolve existing `pending`,
   `recovery_required`, and `needs_attention` attempts before approving more
   batches.
5. Independently confirm payee names, bank details, eligible earnings,
   currency, batch total, fees, and available merchant balance.
6. Before any Live submission, verify the migration and reconciliation gate.
   The user has authorized the NGN rollout, but the current hosted mismatch is
   a stop condition until verified.

The application accepts NGN batches of at least ₦100 and at most 100 earning
items for one instructor and one verified payout profile. Its read-only balance
preflight requires the payout total plus a ₦100 allowance. This check does not
replace the operator's review of provider fees or merchant availability.

## Normal operator flow

1. Open `/dashboard/admin/commercial` as an active Learning administrator.
2. Review the candidate earnings and verified payout profile. Create a batch
   only for one instructor/profile and confirm the exact total. With submission
   enabled, **Approve and send payout** creates the approved reservation and
   submits one immutable Paystack attempt. **Send payout** is available for a
   previously approved batch that has no attempt or a confirmed failed attempt following review. The in-page dialog must show
   the destination and amounts.
3. The server checks the Live balance before creating the immutable attempt.
   If the result is uncertain, leave the attempt in review and use recovery on
   that same provider reference; never submit a replacement transfer.
4. If Paystack returns an OTP challenge, enable
   `LEARNING_LIVE_PAYOUT_BATCH_OTP_ENABLED` for the authorized operator and
   enter the provider's six-digit code once for that attempt. Never retry an
   OTP after an uncertain response.
5. Keep signed webhook processing available. Keep
   `LEARNING_LIVE_PAYOUT_BATCH_RECONCILIATION_ENABLED` enabled while a transfer
   may be in flight. Use **Verify provider status** only to reconcile the
   exact stored reference against Paystack's Live API evidence.
6. Confirm the final batch status and audit history. A transfer is complete
   only after authoritative provider evidence is processed and the financial
   ledger reflects the same amount. The instructor receipt is sent once after
   success is recorded. Provider acceptance or `pending` is not completion.

## Instructor withdrawal requests

The instructor request flow is a review queue over the existing Live batch
system. It does not reserve earnings or call Paystack when the instructor
submits a request.

1. An approved instructor needs an active, verified Paystack Live destination
   and at least ₦100 in earnings that pass the same Live payment, release,
   reservation, and financial-protection checks as batch candidates.
2. The instructor submits the eligible total from the Earnings page. The page
   keeps the request reference and status; a pending request can be cancelled
   until an administrator links it to a batch.
3. In `/dashboard/admin/commercial`, review the request and current candidate
   earnings. Select the instructor's earnings, link the matching pending
   request, confirm the exact selected amount, then approve and reserve the
   batch. The reserved amount cannot exceed the instructor's request.
4. Approval changes the request to **approved · awaiting transfer**. Live
   submission, Paystack OTP, and reconciliation still use their existing
   separate gates. The learner-facing request is **paid** only after the
   authoritative successful transfer has been reconciled into the ledger.
5. Declining a request or cancelling it before batch approval does not modify
   earnings. A linked request with a failed, reversed, or uncertain transfer
   remains in **needs review**; resolve the existing batch through the
   reconciliation runbook before accepting another request.

## Uncertain, failed, or reversed attempts

- If a request times out, the receipt cannot be stored, an OTP response is
  unclear, or the UI reports verification is required, do not submit again.
  Preserve the attempt reference and use provider verification/reconciliation
  after checking Paystack.
- A provider status or identity mismatch, duplicate conflict, or unresolved
  finding is a stop condition. Do not approve a replacement batch or edit the
  database by hand. Escalate to the Learning payout operator and Paystack.
- Only after provider evidence confirms a terminal failed or reversed outcome
  and the batch is reconciled may an administrator review a new payout action.
- If a transfer went to the wrong account, contact Paystack immediately. The
  application cannot reverse an external bank transfer by rolling back code.
- Retain batch, attempt, event, and audit records. Reconciliation is
  forward-only; do not delete receipts or reset an attempt to make it retry.

## Pause and rollback

To pause new payouts, set
`LEARNING_LIVE_PAYOUT_BATCH_APPROVAL_ENABLED=false`,
`LEARNING_LIVE_PAYOUT_BATCH_SUBMISSION_ENABLED=false`, and
`LEARNING_LIVE_PAYOUT_BATCH_OTP_ENABLED=false`. Keep signed webhook processing
and provider reconciliation available for any existing attempts until each is
resolved. Do not disable recovery as a way to make a pending transfer appear
complete. After the open-attempt list and findings are clear, recovery can be
disabled as part of closing the approved window.

If the Worker code itself must be rolled back, restore the last verified
Learning production Worker version through Cloudflare. Keep the additive
financial migrations, provider receipts, audit events, and ledger history;
restore behavior with forward fixes rather than deleting or resetting records.

## Offline verification record

The following existing checks passed without Paystack or production network
calls:

- payout profile migration and UI/application boundaries;
- batch eligibility and identity constraints;
- atomic batch approval and earning reservation;
- submission, OTP, and idempotency state handling;
- provider-event reconciliation and batch settlement; and
- mocked Live transfer provider contracts.

These checks prove application behavior against isolated fixtures. They do not
prove a real transfer, merchant OTP delivery, or the latest hosted migration
ledger. No real transfer or refund was used as a test.
