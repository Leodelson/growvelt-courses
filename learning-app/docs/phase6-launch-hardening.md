# Learning launch hardening — 21 October 2026

The owner approved the Phase 5 visual result on 20 October and confirmed the
teaching application, lesson menus, certificate printing, mobile navigation,
subscription return notice, and management page behaved as expected. Phase 5
visual acceptance is closed. This supersedes the older Phase 5 status in the
14 October roadmap snapshot; it does not close earlier Live financial gates.

## First hardening slice

- Add `nosniff`, same-origin framing protection, and a restrictive cross-origin
  referrer policy through the existing Next configuration. Authentication,
  payment, and unsubscribe URLs use `no-referrer` to protect query values.
  Remove the framework-identification response header. No new runtime service
  or hosting plan is required.
- Preserve the approved profile layout while supplying its missing page
  heading to screen readers.
- Refresh stale regression fixtures for the 60 English FAQs, removed profile
  header navigation, Google One Tap dependency, approved About copy, and login
  activity in both Learning OAuth callback routes. Existing French/Spanish FAQ
  content remains at 10 answers each.
- Upgrade Next.js and its matching ESLint configuration to 16.3.8, sharp to
  0.35.5, and source-map-js to 1.2.2. Apply available compatible js-yaml and
  brace-expansion updates. Installation scripts were disabled for the update.
  The package lock records the resolved versions.

The initial runtime dependency audit reported a critical Next.js dependency
and two high-severity dependency paths. The updated runtime audit
(`npm audit --omit=dev --json`) reports zero advisories at this checkpoint.
That is the current advisory database result, not a complete application
security assessment. Maintainer advisories include
[Next.js ImageResponse](https://github.com/vercel/next.js/security/advisories/GHSA-vcvr-r3jv-pc5j),
[Next.js Image Optimization](https://github.com/vercel/next.js/security/advisories/GHSA-cjq9-62q9-8jv4),
and [sharp's image dependency](https://github.com/lovell/sharp/security/advisories/GHSA-wq5f-xc86-pv6w).

The full audit still reports five high-severity development dependency paths:
`braces` → `micromatch` → `fast-glob` → `@next/eslint-plugin-next` →
`eslint-config-next`. The audit proposes a downgrade to Next's version 14
ESLint configuration; this is not applied to the version 16 application.
Review the upstream fix or an explicitly tested tooling replacement in the
next security pass. Do not describe the full dependency audit as clean.

## Verification

- Production build, including TypeScript.
- Focused ESLint: no errors; one existing raw provider-logo image warning.
- Nineteen Phase 5 presentation/database suites, including the three refreshed
  profile/home/support fixtures.
- Domain-origin/collision/callback/email checks and Auth cookie propagation.
- Paystack signature, callback reference, verified amount and ownership tests;
  Test/Live configuration and disabled checkout boundaries; subscription
  management and company commerce boundaries.
- Local PGlite communications ownership/RLS, opt-in audiences, support replies,
  notification, and status-transition checks.
- `npm run test:phase6:headers` against a local production server on port 4316:
  public FAQ/privacy pages, favicon, recovery page, both OAuth callback aliases,
  and invalid unsubscribe response. Callback and unsubscribe no-store behavior
  and all 60 English FAQ answers are included in these HTTP checks.

These checks do not send emails, sign in to a hosted user account, charge a
card, apply a hosted migration, or certify the production payment settings.

## Second hardening slice

- Stop treating `Sec-Fetch-Site: same-site` as an acceptable substitute for
  same-origin requests. Careers and Learning remain separate trust boundaries.
  Explicit origins must match the request origin, including on each retained
  Learning hostname. Header-less non-browser clients remain compatible and
  still require each protected route's authentication and permissions.
- Add the missing mutation-origin checks to company course assignments,
  public inquiries, newsletter subscription (including its Learning alias),
  and CAPTCHA verification. Validate positive workspace/course IDs and UUID
  assignees before assignment database access. Existing RPC permissions remain
  authoritative; origin validation does not grant access.
- Fix Help Assistant Messages getting stuck on Loading after clicking its
  already-selected tab. Fetch previews only while Messages is open, cancel
  on close, and refresh when reopened. Add initial/return focus, locally scoped
  Escape handling, linked tab/panel semantics, and Arrow/Home/End tab controls.
  The assistant remains non-modal and does not trap focus.

Verification for this slice:

- `npm run test:phase6:api`: execute 14 actual mutation handlers with mocked
  clients. Reject sibling/foreign requests before backend/provider access;
  check Email Center role denial, notification/preference ownership,
  assignment validation/permission denial, public form success, and signed-out
  denial. All three Learning origins have helper-level compatibility checks.
- `npm run test:phase6:assistant`: actual component with isolated hook/event
  fixtures for focus, Escape, tab keys/labels, repeated Messages clicks,
  reopening, and closed-panel fetch suppression. These are not browser or
  assistive-technology certification tests.
- Production build/TypeScript and focused ESLint passed. Domain compatibility,
  Auth session propagation, Paystack signature/amount/ownership, Help Assistant
  structure, and isolated PGlite communications/RLS suites passed again.
- Local production HTTP header/content/callback checks passed again, plus
  rejected sibling-origin POSTs to all four newly guarded routes and the
  newsletter alias. No successful hosted mutation or provider call was made.

The signed Paystack webhook and token-based unsubscribe confirmation were not
converted into browser-origin-only endpoints. No hosted Auth/payment settings,
database migrations, Careers files, or separately uncommitted PWA files changed.

## Third hardening slice

- Stream and cap public form JSON before parsing: newsletter 1 KiB (including
  the Learning alias), CAPTCHA verification 8 KiB, contact/partnership inquiry
  32 KiB. Check actual bytes, not just the declared length; reject unsupported
  content types (415), oversize bodies (413), and malformed JSON/UTF-8 (400).
  Cancel the reader on rejection and do not log request contents. Existing
  JSON clients, CAPTCHA actions, database permissions, and success messages
  stay unchanged. No paid service or hosted configuration is required.
- Remove eager preloading from the retained homepage photo, which now appears
  below the full-height motion opening. Keep responsive sizing and lazy image
  optimization. The approved opening and its motion/data-saver behavior stay
  unchanged.
- Add `test:phase6:json` for exact limits, absent/forged content lengths,
  streamed cancellation, and UTF-8 split across chunks. Extend actual-handler
  fixtures to assert that invalid/oversize requests never reach a database or
  provider. Production HTTP tests check rejection statuses for inquiries and
  both newsletter URLs. CAPTCHA rejection is tested with a fake secret/provider
  fixture, without contacting Cloudflare.
- Build/TypeScript, focused lint, API/assistant fixtures, homepage/opening/motion,
  domain transition, Auth session, and production HTTP header checks passed.

`test:phase6:public` checks six locally served production pages for HTTP 200,
one primary heading, main landmark, viewport, skip link, and image alt attributes.
On this machine the second full HTML GETs were 11–58 ms; decoded HTML was
34,780–68,437 bytes and estimated gzip HTML 7,383–14,659 bytes. These are local
HTTP/HTML baselines, not production timings or browser LCP/INP/CLS. No browser
script/image execution or complete accessibility audit is implied.

An Edge FAQ page was opened for interactive review, but target geometry/input
and screenshot capture were inconsistent during window switching. No interactive
accessibility sign-off was recorded. Keyboard/contrast/mobile overflow and
browser Web Vitals remain open. The current motion regression explicitly
preserves the previously approved button-free loop; its pause-control
accessibility requirement needs review rather than a claim of conformance.

Important remaining abuse gap: body/origin limits are not distributed rate
limiting. Public newsletter INSERT and inquiry RPC access still exist through
Supabase's public roles; direct API traffic bypasses app-route limits. Review
durable quotas and grants together before launch, rather than relying on an
in-memory per-instance counter. No hosted grants or migrations were changed.
The fourth slice below supersedes this accepted-record quota gap; it does not
add a per-attempt, CAPTCHA-provider, or DDoS limit.

## Fourth hardening slice — durable intake activation

Prepared `20261106000000_add_public_intake_quotas.sql`, with table-level guards
for direct newsletter INSERTs and inquiries through the existing public RPC.
Atomic fixed-window counters enforce proposed global/per-email accepted-volume
budgets. Existing records, grants and consent remain intact. Compatible app
handlers return friendly HTTP 429 responses and identical generic 202 responses
for new/existing newsletter addresses.

The isolated SQL tests passed migration/reapply/rollback, permissions, all quota
slots, timestamp spoofing, normalization, atomic rejection, and cleanup. After
the owner started Docker, the real local PostgreSQL test passed four concurrent
global/email hour/day races with observed lock waits and atomic rejected-counter
rollback. Its fresh disposable database was removed; the existing local database
was unchanged. Build/TypeScript, focused lint, API fixtures, public pages/headers,
and Auth/domain regressions also passed.

The owner subsequently approved the single hosted apply. Verified the explicit
Learning project and Ready Production deployment `146282a`, applied only this
file, passed the hosted read-only assertions, and recorded only this version
in migration history. Active function checksums match the tested file; both
intake record counts remained unchanged and no production fixture was submitted.
The homepage, Contact and FAQ pages returned HTTP 200. Hosted accepted-volume
quotas are now active; no Auth/payment, domain, Careers, or paid-service settings
changed. No application redeploy was needed for activation.
See [activation and rollback](phase6-public-intake-activation.md) for proposed
limits, privacy/retention details, residual public API risks, and exact steps.

## Fifth hardening slice — public navigation keyboard review, 22 October

Real in-app-browser checks against the local production FAQ reproduced two
issues: language arrow keys did nothing and Escape discarded focus onto the
document; Escape in the mobile Careers disclosure closed its parent drawer too.
The language globe also lost the global purple focus shadow through a more
specific CSS rule, leaving a nearly white outline against a white surface.

- Language menus now focus the saved option on opening, support Arrow Up/Down
  with wrap and Home/End, link trigger/listbox IDs, and return focus after
  selection or Escape. Leaving the control closes it without moving focus
  back from the user's next destination. Pointer dismissal supports touch.
- Careers Escape is scoped to its disclosure; one Escape closes the submenu,
  another closes the mobile drawer and restores its trigger. No destination
  links, Auth behavior, role permissions or approved layout changed.
- Explicit theme-aware purple focus outlines cover desktop/mobile language
  triggers and options without clipping the option indicator at the popup edge.
- `test:phase6:navigation` executes the actual components in isolated hook/event
  fixtures for both menu variants, saved selection, focus restoration, blur,
  arrow/Home/End keys, linked IDs, and nested Escape propagation.

Browser confirmation on the rebuilt production FAQ: desktop arrow/Home/End,
Enter selection and focus return; mobile language arrows/Escape; Careers
submenu-first Escape; drawer first/last Tab wrapping, scroll lock and cleanup.
At requested viewport widths 320 and 390 px there was no document horizontal
overflow (content widths 305 and 375 px with the browser's scrollbar). The
desktop focus outline resolved to purple `rgb(138, 4, 223)` against white,
and the reviewed tab had no captured console errors. This is a focused public
navigation review, not a complete screen-reader, contrast or signed-in audit.

Build/TypeScript, focused lint, navigation/assistant/API fixtures, existing
homepage/navigation regressions, local public/header HTTP checks and domain/Auth
regressions passed. Six local second HTML GETs were 6–12 ms in this run; these
remain local HTTP timings, not browser or production Web Vitals. Broader page
coverage, the approved motion loop's pause-control question, and real browser
LCP/INP/CLS remain open. No hosted settings, database or payment mutation was
performed for this slice; unrelated local PWA/email-template work was excluded.

## Sixth hardening slice — communications boundaries and failure review

Bound authenticated support open/reply and admin Email Center JSON to 32 KiB,
and notification/preference JSON to 1 KiB. Preserve origin, verified session,
admin role and RPC/RLS checks; reject malformed/non-object JSON before mutation
or privileged client creation. Actual-byte limits include forged length headers
and maximum-length Unicode-escaped valid support fields. Parsing failures use
private/no-store responses. No database or hosted configuration change.

Extended the actual-handler fixtures for these limits, support sender/owner
spoofing, permission/throttle/unavailable responses and invalid thread IDs.
Added real-module login-alert scheduling/provider failure fixtures: deferred
delivery, stable idempotency, timeout/rejection/scheduling failures, missing
configuration/recipient and private-data-safe logs, without network calls.

Production build/TypeScript, focused ESLint, JSON/API/recovery fixtures, PGlite
communications ownership/RLS, login-email structure, Auth/domain/Paystack
regressions and the navigation fixture passed. Local production HTTP checks
passed ten sibling-origin mutation denials plus the existing header/callback
and public body-rejection checks. No successful configured-server mutation,
real email, hosted migration or payment was performed.

The [communications recovery checkpoint](phase6-communications-recovery.md)
records safe incident/rollback steps and gaps found during inspection: login
alerts have no durable retry queue; broadcast delivery claims and unchecked
persistence results still require reconciliation/retry hardening; support
database quota concurrency is not covered by public intake quotas. Do not
describe these pipelines as fully hardened or enable automated retries.

## Owner-requested Email Center upgrade — local stage

After the Careers handoff, the owner approved a separate Learning composer and
specified two email operators. The first local build adds the matching design,
existing branded renderer preview, server-only operator restriction plus the
existing admin RPC, sender/audience/mode controls, persisted revisioned drafts,
consent-aware recipient snapshots and unique claim/checkpoint foundations.
Actual sending, bell and push remain closed. No hosted migration or provider
change, contact sync, push, email or deployment was performed.

See [local build and remaining integration](learning-email-center-upgrade.md).
Build/TypeScript, lint, isolated SQL/validation/API/worker fixtures and existing
Auth/domain/login-email/Paystack regressions passed. Browser fixture checks
exercised real local React/API/SQL save, renderer preview, reload and review,
plus mobile overflow at 320/390 px. Operator addresses are absent from the
generated client bundles. This is not complete delivery functionality: Resend
transports, provider targeting/consent synchronization, account-wide budget
coordination and reconciliation still need implementation/verification before
activation. The prepared migration remains local and unapplied.

Follow-up: the owner confirmed a shared Resend team, and a read-only dashboard
check verified both sending domains and the free-plan usage/segment constraint
(details and timestamp in the Email Center document). A local-only HTTP adapter
adds transactional idempotency, draft-only broadcast preparation and private
rate-limit/error handling. It is not connected to the route or a shared quota
allocator. After the owner's conditional approval and report of Careers'
re-established production mappings/known-good redeploy, the empty General
segment was renamed Growvelt Learning, retaining its ID and zero contacts.
This label-only audience reservation is the sole provider mutation; no contacts,
subscriptions, keys, billing, Learning hosted settings, deployment or real emails
were changed. Sending remains closed and the remaining integration is still open.

The next local slice adds a second unapplied migration for versioned consent
audit/sync state and zero-default Email Center allowance reservations. Settings
and token-unsubscribe use atomic service-only RPCs; stale sync acknowledgements
and pending-sync marketing claims fail closed. A Learning-only exact-audience
planner preserves global suppression and checks the free shared contact ceiling.
The internal account-notice worker connects saved reviews, unique claims, the
allowance ledger, provider adapter and checked checkpoints in isolated SQL/fake
HTTP tests. Each notice also checks fresh shared-provider usage with the same
transactional key and conservative headroom; this is not a cross-product quota
reservation. An internal disabled-by-default consent worker changes only
Learning membership, preserves global suppression, checks version/read-back,
compensates stale adds and retains a non-expiring lease on uncertainty. No
automatic import or background job is enabled. Broadcast workflow/queued-audience
ownership, webhook reconciliation, HTTP activation and shared-account operational
coordination remain required; nothing was deployed/applied/sent in this slice.

## Remaining Phase 6 work, in order

23 October activation follow-up: the dedicated Learning marketing credential
and five sender identities are configured in Learning Production; the approved
owner-only broadcast reports one delivered recipient in Resend and is reconciled
to `sent` in Learning. The owner then approved bounded `admin-live` broadcasts
with an explicit cap of 100 opted-in Learning accounts. Exact review, suppression,
free-plan safeguards and no automatic import remain required. Transactional
quota defaults and bell/push remain unchanged. See the latest Email Center
checkpoint; older sending-disabled/local-stage entries are retained history.

Latest approved-release checkpoint, 23 October: the three Email Center migrations
are applied to Learning only, with matching recorded sources, 12 RLS tables and
17 service-only functions verified. All 13 users are preserved, all new delivery
records are empty, and quota defaults remain zero. The owner approved an isolated
push/deployment with sending disabled; final local build/TypeScript passed.
No contacts were imported or emails sent. Activation/provider configuration and
the owner-only real test still require their separate checks. Earlier local-only
notes below are historical; Phase Six and all payment gates remain open.

23 October Email Center checkpoint: local broadcast preparation/dispatch,
exact-recipient 15-minute approval, controlled-test allowlist, and recovery/
cancellation/history are connected and tested with fake provider calls and all
three real local migrations. Build/TypeScript pass. No migration, push/deploy,
contact import or real email was performed. Read-only hosted audit found 13
confirmed Learning accounts and **zero marketing opt-ins**, including the owner
currently opted out. The owner-only controlled test therefore awaits self opt-in,
sender/configuration verification and explicit release/import/send approval.
See `learning-email-center-upgrade.md` for the exact sequence and rollback.
Broad/unattended marketing, automated consent scheduling/webhooks and unverifiable
outcome recovery remain gated; this does not close Phase Six or activate checkout.

1. Resolve or document the upstream development-tool advisory and continue the
   broader role/API authorization, input-abuse/rate-limit, and secret-boundary
   review beyond the tested handlers, using isolated local fixtures.
2. Perform keyboard, focus, contrast, mobile viewport, and page-performance
   checks on the current public and signed-in experiences. Record real results
   rather than treating the completed visual sign-off as an accessibility audit.
3. Verify production canonical/robots/sitemap and old-host behavior; review the
   separately uncommitted PWA work before considering it for release. Google
   One Tap's production prompt was deferred by the owner and is still pending
   confirmation.
4. Verify existing logging, email failure handling, incident steps and rollback
   deployment references using available free facilities.
5. Prepare the learner Live checkout activation checklist: merchant readiness,
   the correct HTTPS callback and webhook, isolated credentials and switches,
   ownership/amount verification, recovery/refund handling, and a separately
   approved controlled real purchase. Live activation is not implied by passing
   configuration unit tests.

Company paid learning still requires the agreed verified Live charge,
settlement batch, matching bank credit, locked seller release/reservation writer,
and final operational verification. Instructor payouts, company seller outflow,
and Live subscriptions retain their separate gates. No hosted payment/Auth,
DNS, database, or Careers changes are part of this slice.

## Seventh hardening slice — administrative review request boundaries, 27 November

The Learning provider-verification and instructor-application review POST routes
now validate path IDs, authenticate the session, and confirm the Learning Admin
role before reading request bodies. Both use the shared streamed JSON reader with
a 16 KiB cap, reject non-JSON/malformed/oversized bodies with private no-store
responses, and preserve the existing review decisions and notification flow.

Actual-handler API fixtures cover malformed, wrong-content-type, and oversized
requests; signed-out and non-admin requests are denied before body reads; valid
authorized reviews still call the existing review RPCs. The focused Phase 6 API
suite, focused ESLint, TypeScript, and Cloudflare Vite production build passed.
The Vite build emitted its existing sourcemap/bundler-timing warnings but
completed successfully. No migrations, hosted configuration, or outbound email
were changed. The wider route/authorization audit and remaining Phase 6 checks
are still open.

## Eighth hardening slice — administrator payment operation request limits, 27 November

The Learning admin refund initiation, payment recovery, refund recovery, and
dispute recovery POST routes now parse JSON through the shared streamed reader
after same-origin, session, and admin-role checks. Refund initiation is capped
at 16 KiB to preserve its bounded operator note; the other three identifiers-only
requests are capped at 1 KiB. Invalid content types, malformed/non-object JSON,
and oversized payloads receive private no-store errors before any privileged
database client or payment provider call.

The actual-handler API fixture covers invalid and oversized inputs, forged
Content-Length, field-validation compatibility for valid JSON, and denial of
signed-out/non-admin requests before body reads. `test:phase6:api` and focused
ESLint pass. The Cloudflare Vite production build completes successfully with
the existing sourcemap, duplicate CSS output-name, and bundler-timing warnings.
The standalone TypeScript check still reports only stale generated `.next/types`
route declarations (`AppRoutes`, `LayoutRoutes`, `ParamMap`, and
`AppRouteHandlerRoutes`); the production build itself passes. No database,
provider, email, or hosted configuration was changed. Broader route coverage,
monitoring/rollback, and the remaining Phase 6 exit checks are still open.

## Ninth hardening slice — administrative payout request boundaries, 27 November

The four Learning instructor payout-batch handlers and four payout-item handlers
now confirm same-origin, authenticated Learning Admin access before reading the
request body. Streamed JSON caps are 4 KiB for the bounded 100-earning approval
selection and 1 KiB for identifier/OTP actions. Wrong content types, malformed
or non-object JSON, and oversized bodies return private no-store errors. Existing
feature gates, approval rules, idempotency, test/live provider behavior, and
recovery semantics are unchanged.

Actual-handler API fixtures cover wrong content type, malformed/non-object and
oversized bodies with forged content lengths, valid JSON field validation, and
signed-out/non-admin requests rejected before the body is read. No payout,
provider call, database mutation, or hosted configuration change was used for
verification. The wider authorization/rate-limit/secret review and the remaining
Phase 6 exit checks remain open.

## Tenth hardening slice — streamed Paystack webhook body limit, 27 November

The public Paystack webhook now reads the signed UTF-8 body incrementally and
enforces its 256 KiB limit against actual streamed bytes. Oversized declared
lengths are rejected before reading; missing or forged-low lengths cannot bypass
the streamed cap. Rejected streams are canceled and return a private no-store
413 response. Signature verification still receives the full decoded body text
for accepted requests, and webhook event processing is unchanged.

Actual-route fixtures cover the exact size boundary, streamed overflow with a
forged short Content-Length, and declared overflow before consumption. Signature,
database, payment, and email integrations are mocked; no real webhook or payment
was sent. Remaining Phase 6 review and launch checks stay open.

## Eleventh hardening slice — remaining JSON request limits, 1 December

The remaining Learning API handlers that parse JSON directly now use the shared
incremental byte-limited object reader. Limits are 1 KiB for identifiers and
bank/account routing fields, 4 KiB for compact admin receipts, 8 KiB for account
deletion and bank reconciliation evidence, 16 KiB for provider verification,
32 KiB for bounded company seat selections and purchases, and 4 KiB for learner
checkout initialization. Existing origin, authentication, role, field-validation,
and mutation ordering stays in place. Wrong content types, malformed input, and
oversized streams return private no-store errors before provider or privileged
write work.

The actual-handler API boundary suite now exercises these routes, including
forged-low Content-Length overflow and approved-instructor payout-profile
authorization. Providers are mocked; no account deletion, payout, bank match,
company purchase, or payment was performed. The broader authorization and
secret-boundary review, live monitoring/rollback checks, and remaining Phase 6
exit checks stay open.

## Twelfth hardening slice — subscription checkout helper boundaries, 1 December

A follow-up scan found that the three subscription API route files delegate
request handling to shared helpers, so the route-file-only scan had missed
their JSON reads. Test and Live subscription checkout now use the shared
streamed object reader with a 1 KiB limit, after same-origin and signed-in-user
checks and before creating a privileged client or calling a payment provider.
The plan and request identifiers, checkout reservation flow, feature gates,
and payment behavior are unchanged.

Actual-helper API fixtures cover signed-out requests rejected before body reads,
wrong content type, malformed and non-object JSON, oversized requests with a
forged-low Content-Length, and valid-shaped JSON reaching only mocked
reservation handlers. No provider, payment, or database mutation was performed.
The Phase 6 API suite, focused ESLint, and Cloudflare production build pass.
The broader role/authorization, rate-limit, secret-boundary, monitoring,
rollback, and remaining Phase 6 launch checks stay open.

## Thirteenth verification checkpoint — API and subscription boundaries, 1 December

The current production checkout passed `npm run test:phase6:api`. The isolated
subscription checkout-core, management, Live-plan, and database lifecycle suites
also passed. The database fixture covers Live/Test separation, signed provider
events, duplicate and out-of-order event handling, retries, cancellation,
renewal, entitlement expiry, and coexistence with one-time purchases. Provider
calls were mocked; this checkpoint made no real charge, refund, transfer, email,
or hosted database write.

A scoped route review confirmed same-origin and active-admin protection for
matured earnings release; same-origin and signed-in checks for welcome email;
enrollment ownership and bounded input for lesson reports; unguessable-token
confirmation for unsubscribe; and origin, signed-in, and bounded-body checks in
the shared Test/Live subscription checkout handlers. No access-control gap was
identified in these routes. This does not close the wider authorization,
distributed rate-limit, or secret-boundary review.

Cloudflare's production page showed Learning version `bb0afd4d` at 100%, built
from `bee83a0d` on `codex/learning-production-git-release`; the production build
was Ready. The remaining Phase 6 work is a read-only verification of production
feature-flag values by name (without opening secrets), monitoring and rollback
references, canonical/security/cache responses, and keyboard, mobile, contrast,
and performance behavior on the release candidate. No live financial gate is
changed by this checkpoint.
