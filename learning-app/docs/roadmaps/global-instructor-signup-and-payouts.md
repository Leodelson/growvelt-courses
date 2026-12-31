# Growvelt | Instructor signup and global payouts

**Current milestone — Phase 3 seller eligibility.** First NGN settlement and receipt verified on 31 December 2026. International payouts and unattended withdrawals remain disabled. Native CAPTCHA remains deferred.

Use the checkboxes for verified outcomes. Record evidence, environment and remaining risks before closing each phase. Obtain separate approval for production releases, provider activation, migrations, live transfers and payment changes. Estimates are engineering days, excluding external approvals.

## 0 · Baseline audit — Partial

- [x] 0A. Trace Teach, signup, CAPTCHA, callback and application. Reproduce the public-to-Worker rejection in isolation. No individual incident trace available.
- [x] 0B. Inspect aggregate database evidence and source. Live NGN collections exist. Course earnings and resource entries use separate ledgers. No completed instructor settlement seen at audit time.
- [ ] 0C. Confirm deployed flags, masked provider permissions, scheduled reconciliation and hosted auth configuration. Document unknowns separately from live evidence.

### Cloudflare runtime checkpoint — Read-only evidence

- [x] The current Worker metrics show 6.73k invocations in the last 24 hours, 0.19% exception rate, 0.53% HTTP 5xx rate, and 13 **Exceeded CPU limit** outcomes. The reported 1102 is consistent with those CPU-limit failures. This does not identify the responsible route.
- [x] Workers Logs has no top-error data and Observability/issue detection are disabled. No runtime setting was changed. Memory is not established as the cause.
- [x] The Turnstile widget list currently shows the Learning Authentication widget and its four configured hostnames with 0% “Likely human”; the earlier siteverify warning banner was not present on this read-only visit. The app source calls Cloudflare Siteverify unless the separate Supabase verifier flag is selected. Current request-level Siteverify correlation is still unknown.
- [ ] Correlate one fresh challenge against the production Siteverify route and identify the CPU-heavy endpoint from bounded logs/traces before changing logging, limits, or deployment settings.

Low complexity. Read-only access only. Keep secrets and personal records out of evidence.

## 1 · Instructor signup — In progress | 1–2 days

Depends on 0A. Preserve CAPTCHA, email confirmation, anti-abuse controls and existing OAuth. No payment or schema changes.

- [x] 1A. In `app/api/auth/verify-turnstile/route.ts`, use the existing trusted Learning forwarder check and compare the CAPTCHA hostname to the validated public origin. Reject missing, unrelated and cross-site origins. Log only status and reason.
- [x] 1B. In `app/lib/auth/turnstile.ts` and `app/components/auth/`, handle expiry, retry, missing production site key, provider and network failures. Discard submitted challenges.
- [x] 1C. Exercise the real form and route locally with simulated providers. Verify direct and forwarded requests, wrong actions and hosts, expired or used tokens, rate limits, connectivity, and the Teach email callback destination.
- [x] 1D. Read production Supabase attack protection, hooks, signup providers, redirects, rate limits and audit settings. See findings below. No settings changed.
- [x] 1D.1. Approved only on the existing free plans. Matched the public widget to Learning configuration. Tested native token handoff for signup, sign-in and recovery with isolated providers. Six local regression suites and TypeScript passed. No changes to Careers, OAuth or payments.
- [ ] 1D.2. Confirm the Learning widget hostname restrictions and matching secret, then coordinate Supabase Turnstile activation and the Learning Worker setting LEARNING_AUTH_CAPTCHA_VERIFIER=supabase. Never select native routing before Supabase enforces it. Keep Growvelt verification as the default until cutover. Do not rotate credentials or upgrade plans.
- **1D.2 checkpoint — activation pending.** Release dd00dabc serves the compatible client on www. The Learning widget allows www.growvelt.com, learn.growvelt.com, www.courses.growvelt.com and localhost. Review development host isolation before switching. Supabase showed CAPTCHA off on Free. Neither production form was saved because dashboard timeouts prevented a reliable coordinated change. No secret transferred. Confirm both controls and rollback access before retrying.
- [ ] 1D.3. Verify native enforcement, signup, email confirmation, password login and recovery with fresh challenges. Older open tabs must refresh. Never consume one token twice. If cutover fails, restore the previous verifier and provider settings together.
- [ ] 1E. In an approved isolated environment, test actual email confirmation through to /teach/apply on desktop, mobile Chrome and Safari. Verify Google, returning users, password recovery, learner signup and denial of invalid/replayed challenges. Check no sensitive logging.
- [x] 1F. Pushed 88c3956e to the release branch. Confirmed updated signup client on www and HTTP 400 for the same empty challenge that previously returned 403. CAPTCHA remains required. Six local suites and TypeScript passed. Lint had two existing navigation warnings.
- [x] 1G. User reported a successful test. Reviewed aggregate hosted Auth events. Keep fresh email confirmation separate from this report.
- [ ] 1H. Confirm a new email/password registration, confirmation and /teach/apply landing. The snapshot about 55 minutes after the release commit showed zero new accounts since that commit. This does not identify the user's test method or prove failure.

### Retry checkpoint

- Supabase changes were cancelled and the Worker change was never deployed. Discard any remaining Worker draft. Do not save either switch independently.
- All six local suites below plus `node scripts/test-phase6-login-email-recovery.mjs` passed. The public verification route rejected a dummy token from www with HTTP 400. This confirms rejection only. Cloudflare's missing Siteverify warning remains unresolved until a valid challenge is correlated with successful validation.
- Before retrying native enforcement, verify production widget pairing, hostname scope and a coordinated rollback in isolation. Keep direct Auth coverage open. No plan upgrade.
- Manual evidence needed with a fresh address on Teach. Confirm the email link returns the instructor to the application, then sign out and sign in again. Repeat on mobile and check learner signup, Google and password recovery separately. Record only browser, pass/fail and sanitized error.

### Supabase production review

- New registrations, email and Google enabled. Email confirmation required. Anonymous login and manual identity linking disabled. Site URL and /auth/learning/callback with next on www.growvelt.com match the app. Review legacy, localhost, preview and pilot callback entries for retirement before removing any.
- Signup, recovery and related endpoints each allow 30 requests per five minutes per IP. Token verification allows 30, password/PKCE sign-in and refresh 150. Minimum email interval is 60 seconds with custom SMTP. Hourly mail limit was masked.
- Growvelt checks Turnstile at its application endpoint. Native Supabase CAPTCHA is off and no Auth hooks were listed. Direct Auth enforcement is therefore unconfirmed. Enabling the toggle alone could break existing flows. Leaked-password protection is also off.
- Unified logs, Auth only, 60-minute sample — 96 successes, one client warning, zero server errors. The warning was not attributed to signup. Database audit-log writes are off. No raw user data retained in this document.

Local evidence from learning-app

- `node scripts/test-instructor-signup.mjs` — passed with mocked Siteverify and Supabase.
- `node scripts/test-phase5-auth-navigation-states.mjs` — passed.
- Repaired and passed `node scripts/test-phase5-teaching-entry.mjs` and `node scripts/test-phase6-api-boundaries.mjs` with current navigation and isolated provider fixtures.
- Passed `node scripts/test-auth-no-role-choice.mjs` and `node scripts/test-auth-session-propagation.mjs`. Simulated successful and expired email callbacks return to the application and error page respectively.
- Hosted baseline before release — /teach/apply preserved the signup destination. Public Supabase settings showed signup enabled, email and Google enabled and automatic confirmation off. An empty challenge from the public origin returned the reported 403 before challenge validation. Recheck for missing-token rejection (400) after deployment. No accounts created.

## 2 · Provider eligibility — In progress | 1–2 days plus responses

Research only. No onboarding, provider contact, live transfers, new services or payment changes. No international route has been cleared for Growvelt.

- [x] 2A.1. Compare public eligibility, bank coverage, costs and operations. See below.
- [x] 2B.1. Record preliminary route decisions. These are policy recommendations, not live enforcement.

- [ ] 2A. Obtain written Nigerian marketplace approval and compare Flutterwave dashboard/API and Zenith corporate transfer terms, FX, funding currencies, limits, fees, settlement and outbound IP requirements.
- [ ] 2B. Build a residence × bank country × account type × currency matrix. Verify identity, ownership, sanctions screening and data retention with provider and compliance advisers. Russia residence with Moldova or Kyrgyzstan cards stays blocked absent explicit clearance.
- [ ] 2C. Approve at least one viable route with a costed sample quote or record no-go. No assumption that USD merchant settlement enables transfers.

### Eligibility and cost evidence

Flutterwave's [Nigerian terms](https://www.flutterwave.com/ng/terms) list online marketplaces for pre-approval. Obtain written acceptance of a Nigerian education marketplace paying third-party instructors from externally collected Paystack proceeds. [Corporate verification](https://www.flutterwave.com/us/support/onboarding/onboarding-requirements-for-using-flutterwave-in-nigeria) alone does not establish that permission.

| Residence | Destination and method | Decision |
|---|---|---|
| Eligible domestic instructor | Nigeria, verified NGN bank account | Keep existing Paystack path |
| Ghana or Kenya | Own local bank in same country, GHS or KES | Candidate pilot only after written approval and demand |
| Russia | Moldova, card | No verified card route. Hold |
| Russia | Moldova, own EUR account at a participating SEPA bank | [SEPA membership](https://bnm.md/ro/node/69062) alone is insufficient. Hold for bank, provider and compliance clearance |
| Russia | Kyrgyzstan, card or bank account | No documented route in the bank table. Hold |
| All other combinations | Any new provider, destination or currency | Default closed until individually cleared |

[Bank API table](https://developer.flutterwave.com/docs/payout-outflow/bank-account-transfer) lists Ghana GHS, Kenya KES, Malawi MWK, Nigeria NGN, Tanzania TZS, Uganda UGX, Cameroon XAF, Côte d’Ivoire and Senegal XOF, South Africa ZAR, Zambia ZMW, UK GBP, SEPA EUR, US USD and Nigerian USD domiciliary accounts. Sierra Leone is listed as SLL. Confirm the accepted currency code before use. Pricing, wallet conversion or mobile money listings alone do not establish bank API coverage.

[Published bank fees](https://flutterwave.com/ng/support/pricing/pricing-for-transfers-and-payouts) include GHS 10, KES 100, ZAR 10, EUR 20 SEPA, GBP 20 UK and USD 40 US. A USD 100 withdrawal incurs 40% in base fees at that rate, versus 5% at USD 800. Illustrations only. Preserve existing shares and obtain agreement on fee allocation. Compare net received after FX spread, VAT, funding, intermediary, receiving and return charges. [Indicative processing](https://www.flutterwave.com/gb/support/payments/how-long-does-a-transfer-take) includes same-day Ghana and Kenya and three business days for US bank payouts. Reconcile final provider status independently.

[Wallet matrix](https://flutterwave.com/ng/support/payments/what-currencies-can-you-transfer-to) includes NGN to USD, EUR, GBP, GHS and KES. Confirm actual funding rights, fee wallet, live rate and quote expiry. [Published FX limit](https://flutterwave.com/ng/support/payments/fx-conversion-limit-on-flutterwave) is USD 1,000 equivalent daily per wallet, subject to account confirmation. Paystack USD collection does not fund Flutterwave automatically.

### Lower-cost shortlist — research only

Set Flutterwave aside for small US withdrawals. No outreach requested. [Grey Business eligibility](https://business-support.grey.co/en/articles/17600355-which-countries-and-businesses-are-eligible-for-grey-business) includes Nigeria and education. [Published fees](https://business-support.grey.co/en/articles/17132838-grey-business-pricing-and-fees) list no setup or monthly account fee, USD 2 outbound ACH or FedNow at USD 100 or 500, and 0.5% with a minimum of 2 currency units for EUR SEPA and UK GBP (2 at 100, 2.50 at 500). Incoming ACH costs USD 2 separately. These figures exclude FX and other funding costs.

Before selection confirm marketplace permission, Paystack proceeds, NGN conversion or Zenith USD funding, residence and bank eligibility, reconciliation and actual recipient net. No verified route for the Russia-resident prospect. [Wise account restrictions](https://wise.com/help/articles/1BiZug47g2xLksV6BoaO4I/i-cant-sign-up-for-wise-in-russia) and [Payoneer disclosures](https://investor.payoneer.com/static-files/5ef7d320-3bfe-4740-9054-212510feaa03#page=30) rule out relying on either for a new account there. Keep [Paystack domestic transfers](https://support.paystack.com/en/articles/2132866) unchanged.

### Decision gate before Phase 3

1. Ask Flutterwave for written marketplace and payout-only approval, business verification checklist, permitted funding source, exact country pairs, residence restrictions, eligible personal and business accounts, beneficiary ownership checks, screening and retention rules. Obtain explicit clearance for the residence and destination together. Do not collect card numbers or send identity documents in ordinary email.
2. Obtain comparable written quotes from Flutterwave and [Zenith corporate banking](https://www.zenithbank.com/media/1468/foreign_funds_form.pdf) for the same recipient amount and destination. Confirm minimums, monthly charges, taxes, transfer limits, timing, reversals and disputes. Record dated evidence without personal data.
3. Prefer low-volume, admin-approved dashboard transfers only if permitted, with one reserved withdrawal, unique reference, independent review and status reconciliation before marking paid. [API automation](https://developer.flutterwave.com/docs/payout-outflow/introduction) requires API transfer activation and IP allowlisting. Confirm stable outbound IP cost before committing. Never retry an uncertain transfer through another provider.
4. Require a written go/no-go per route, a costed example and owner approval. Until then, avoid paid sales for unsupported instructors. Phase 3 must test blocked publishing and checkout, including previously published products. Leave existing balances payable and prevent duplicate withdrawals.

## 3 · Paid publishing controls — Local checks passed, activation pending | 2–4 days

Depends on approved eligibility policy. Add restricted payout corridors and a server-side eligibility service to course, resource and subscription publishing and checkout.

- [x] Local policy simulation in `scripts/phase3-local`. Run `node scripts/phase3-local/check.mjs` from learning-app. 139 decisions passed using the original profile table definition and synthetic product and clearance fixtures. Existing access and drafts pass through to ordinary permissions. No production integration. Review missing residence and clearance data for existing sellers before enforcement.
- [x] Small NGN simulation. Gross minimum ₦100, first tier ₦10 instructor-paid transfer fee, net ₦90 at minimum and ₦190 at ₦200. [Paystack minimum](https://support.paystack.com/en/articles/2132866) and [pricing](https://support.paystack.com/en/articles/2130370). Tested below threshold, held funds, suspension, duplicate requests, approval, pending state and simulated amount/reference matching.
- [x] Local NGN withdrawal integration. A forward migration snapshots the fee on new requests and batches, sends gross minus fee, reconciles the exact provider net, and separates net transfer from allocated fee lines in the balanced settlement ledger. Instructor and admin views show gross, fee and net. Existing request/batch records default to zero fee; the ₦100 balance buffer remains unchanged. Regression tests cover fee tier boundaries/gaps, ₦200 gross request → ₦10 fee → ₦190 bank payout, admin review, duplicate processing, reversals, and settlement of a legacy zero-fee batch with nonzero ledger constraints. International payouts remain disabled.
- [x] Local compatibility check. Simulated settlement preserved the full legacy amount and the new ₦200 request settled with ₦190 sent. Keep personal Grey accounts out of USD settlement. [Paystack requirements](https://support.paystack.com/en/articles/2130690).
- [x] Isolated minimum withdrawal. ₦100 gross settled at ₦90 after ₦10. A changed balance, destination or fee rolls back the request. Same-key replay returns the original request and a second open request fails. TypeScript, targeted lint, provider simulation, refund, checkout and earnings boundary checks passed.
- [x] Read-only linked database check found the ₦1,000 rule, no fee column, zero pending requests and zero active batches in the queried states. Repeat at cutover. Paystack lists separate [stamp duty](https://support.paystack.com/en/articles/7573314) for transfers from ₦10,000. Instructor pays transfer fee and applicable duty. Gross ₦10,075 covers ₦10,000 sent plus ₦25 fee and ₦50 duty. Fee gaps require a higher eligible total. Linked rollback rehearsal passed.
- [ ] Release coordination. Temporarily pause new requests and approvals during migration and app switch. Refresh older clients. Verify grants and hosted RPCs before reopening. No Luna-authored revision identified in available history.
- [ ] Hosted release and verification. Verify the new minimum and charged amounts after release. Before release, review the migration against the hosted schema, verify fee schedule freshness, and confirm payout feature flags. Then test ₦100 and ₦200 gross sandbox examples, a fee-tier gap, admin approval, exact net provider amount, repeat/replay protection, refund/reversal handling, and unchanged course/resource payment and withdrawal paths. Keep the Paystack balance buffer separate. Do not initiate real transfers during verification.
- [ ] International USD disabled. Evaluate Grey Business first for eligible US payouts. No automatic NGN-equivalent threshold. Require the actual provider minimum, fees, verified funding and approved residence/bank combination.

### 3C · NGN payout action and receipt release — First settlement verified, mobile checks open

- [x] Replace the batch-reference typing gate with an explicit Growvelt confirmation dialog and a pending spinner. Keep the existing idempotent transfer attempt, balance preflight, admin checks, and no-retry behavior for uncertain outcomes.
- [x] Add an idempotent instructor payout receipt email. It is sent only after the signed Paystack event (or verified recovery result) is processed and both payout attempt and batch are recorded as succeeded. The message breaks out gross, transfer fee, stamp duty, bank amount, masked destination, and provider reference.
- [x] Hosted retry confirmed the fee migration and the existing six notification types. The ₦165 batch is assembled with a ₦10 fee. Live bank verification and recipient creation from the separate workspace already exist in the release branch.
- [x] Applied only the payout receipt constraint extension and verified server read permissions. Other local migrations are absent from hosted history. Avoid a bulk push.
- [x] Production settlement verified on 31 December 2026. One successful ₦155 attempt, ₦10 fee, ₦0 duty, ₦165 gross. Three distinct earnings paid with three balanced ledger transactions. No reconciliation findings. One receipt marked sent in one attempt. Owner confirmed one bank credit and email delivery.
- [ ] Separately verify combined approval and submission on a new request. The settled batch was approved before the one-step release. No additional live payment authorized.

- [x] Simulate exact funding, one kobo short and unavailable balances. Use the gross when the recorded charge matches the server quote. Retain the allowance for legacy or unconfirmed fees.
- [ ] Check both dialogs on a real phone and cancel without submission. Isolated button layouts passed at 320, 390 and 1200 px.

Do not resubmit the settled batch. Preserve the existing reference for reconciliation.

**3A inventory, 31 December 2026.** One of 16 approved profiles has an active NGN Paystack live recipient. The three attributed published priced courses outside company test mode, one published paid resource and one active live subscription plan match a recipient. Eighteen other published priced courses have no instructor ID. All 18 also lack an organization. One enrollment, zero orders. Platform terms resolve for all 18 but do not establish ownership. Preserve access and block new paid orders under the proposed rules until ownership is verified. One available and one held course earning, no resource entries or remittances, one non-renewing subscription. No changes to settlement.

- [x] 3A. Default new corridors off. Audit existing sellers and obligations before enforcement.
- [x] 3B (local simulation). Test direct API and UI paths for unsupported, expired, suspended and verified sellers. Block unsupported new sales, preserve drafts, eligible free content and existing buyer access.

Run from learning-app with Node. No provider requests or production writes.

- node scripts/phase3-local/check.mjs
- node scripts/phase3-local/test-activation.mjs (isolated PostgreSQL fixtures with representative function bodies)
- node scripts/phase3-local/test-routes.mjs (mocked checkout refusals and three-language moderation feedback)

- [ ] 3B release. Review the existing seller’s residence, destination and evidence independently. Rehearse against full schema including distribution channels and existing buyer downloads, refunds and renewals. Verify all four routine definitions again. Obtain separate approval before activation. Leave automatic and international withdrawals disabled.
- [ ] Reliability. Investigate Worker 1102 on /dashboard/instructor/courses at 2026-12-31 15:18:18 UTC, Ray a72a418ae8b30a7b. Release changes reuse a Supabase client within one React render, reduce profile lookups, halve the list size and reduce prefetching. Production recheck still shows 18 unassigned courses, one active payout profile and no independent clearance table. No activation or seller exemptions. Confirm runtime cause and results in production logs before closing.

## 4 · Verified destinations — Not started | 3–5 days

Depends on 2–3. Extend instructor Payout profile and admin review with protected destination and compliance records. Preserve Nigerian Paystack profiles.

- [ ] 4A. Validate legal ownership and provider-specific fields. Store masked details and provider identifiers. Require reauthentication and reverification for changes.
- [ ] 4B. Test tenant isolation, role permissions, mobile layouts, translations, mismatches and destination changes. Only verified destinations may be selected.

## 5 · Accounting and reservations — Not started | 4–7 days

Depends on 3–4. Review earnings, subscription invoices, resource entries, remittances and payout RPCs. Preserve 75/25 terms, existing holds and NGN rules.

- [ ] 5A. Link reservations to original sources without copying spendable balances. Separate currencies, use minor units and snapshot quotes, fees, FX expiry and net amounts.
- [ ] 5B. Test concurrency, duplicate requests, refunds before and after payout, disputes, recovery, rounding and test/live isolation. Reconcile every unit to its source and prevent double withdrawal.

## 6 · Manual payout pilot — Not started | 3–5 days

Depends on 5 and provider approval. Extend admin batches, provider attempts and audit history.

- [ ] 6A. Reserve funds and snapshot verified destination before approval. Separate maker and reviewer. Require unique external references and independent confirmation.
- [ ] 6B. Simulate declines, missing evidence, timeouts, duplicates and reversals. Unknown outcomes remain reserved. No staff-only mark-paid action. Decide whether volume justifies automation.

## 7 · Provider automation — Optional, not started | 5–8 days

Depends on 6 and explicit API approval. Add an isolated payout router, provider adapter, protected events and webhook handler. Leave learner Paystack checkout unchanged.

- [ ] 7A. Validate approved networking, sandbox secrets, quotes, idempotency, version-specific webhook authentication and provider lookup.
- [ ] 7B. Simulate forged, delayed, duplicate and out-of-order events, outages and reversals. Only matching provider-confirmed outcomes settle. Reconcile before retry.

## 8 · Certification — Not started | 3–5 days

Depends on 6 and, if selected, 7. Use sandbox fixtures and bounded reconciliation jobs.

- [ ] 8A. Regress registration, Paystack NGN, courses, resources, downloads, subscriptions, team training, refunds, disputes and Nigerian withdrawals. USD remains disabled.
- [ ] 8B. Verify permissions, ledger conservation, reconciliation, capacity and rollback. No unresolved financial discrepancies.

## 9 · Restricted release — Approval required | 2–4 days

Depends on 8. Use independent flags, one approved corridor, one verified instructor and a low limit.

- [ ] 9A. Deploy disabled with approval. Verify isolation and emergency suspension while continuing outstanding reconciliation.
- [ ] 9B. Obtain separate authorization for one live test. Confirm recipient receipt, provider settlement and balanced records before any expansion.

## 10 · USD expansion — Blocked pending banking approval | 5–10 days

Depends on Zenith, Paystack activation, approved settlement routes and 9. Keep USD Coming soon.

- [ ] 10A. Verify corporate USD settlement, USD prices, course and resource checkout, earnings, refunds and payout eligibility.
- [ ] 10B. Prove end-to-end USD reconciliation and NGN isolation before requesting separate launch approval.

## 11 · Instructor-initiated automatic NGN withdrawals — Planned last | 5–8 days

Depends on verified reconciliation, explicit production approval and a separate off switch. No scheduled sweep of old requests.

- [ ] 11A. Simulate eligibility without sending. Require matured available earnings, verified destination, fresh identity checks, limits, no active holds, adequate funding and a confirmed fee quote. Route exceptions to manual review.
- [ ] 11B. After instructor confirmation, reserve funds atomically and submit once without routine admin approval. Respect provider authorization requirements. Lock uncertain transfers pending verification.
- [ ] 11C. Test concurrent requests, changed bank details, duplicate callbacks, insufficient balance, timeouts, refunds, failures and reversals. Verify one balanced settlement and one receipt after confirmed success.
- [ ] 11D. Require separate approval for a limited live pilot. Verify emergency suspension blocks new submissions while reconciliation continues. Expand only after bank credit, accounting and email checks pass.
