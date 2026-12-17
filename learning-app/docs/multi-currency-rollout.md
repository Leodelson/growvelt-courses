# Growvelt Learning multi-currency rollout

## Goal

Enable learners to purchase courses in NGN or USD, preserve Growvelt's current commercial terms, and pay instructors using verified methods appropriate to their country and payout currency.

Existing NGN course prices remain the source prices for automatic USD conversion. Learners can choose their payment currency. Save the final quote, rate, currency and source price when creating an order. Use that same order currency for payment verification, accounting, refunds and receipts.

## Roadmap

| Phase | Deliverable | Status |
| --- | --- | --- |
| 1 | Separate NGN and USD instructor balance summaries, audit monetary constraints and currency totals across the database and admin UI | Balance summary drafted locally and calculation check passed. Accounting changes pending. |
| 2 | Automatic USD pricing, trusted rate source, rate freshness, currency selection and consistent prices across catalog, course detail and checkout | The local test preview uses daily Frankfurter rates and stores quotes. Test learners can switch between NGN checkout and a USD preview. Catalog integration remains pending. |
| 3 | Paystack USD course checkout, currency-aware orders and verified payments, idempotent enrollment and receipts | Test-mode initialization and expected-currency verification prepared locally. USD verification and NGN regression checks passed. Isolated test order snapshots and replay-safe captures passed local database tests. Browser checkout, signed webhook and learner reconciliation, sandbox enrollment and an on-screen receipt are wired locally. A provider round trip is pending. |
| 4 | Currency-specific commissions, fees, protected earnings, refunds, disputes and settlement reconciliation | Sandbox captures preserve the split. Local tests cover settlement differences, fees, full refunds, disputes and chargebacks. Verified provider event ingestion, partial refunds and production accounting remain pending. Preserve the existing commercial terms and 14-day protection period. |
| 5 | Verified instructor payout methods by country and currency, withdrawal eligibility, approval, transfers and reconciliation | Synthetic USD destinations, whole-earning reservations, approvals, simulated transfers, retries and post-payment reversal review tested locally. Country support, provider verification, live transfer integration and approval UI pending. |
| 6 | Database migration tests, end-to-end checkout and refund tests, payout verification, desktop/mobile checks, production rollout | Production build and TypeScript passed locally. Isolated Edge switch checks passed at nine container widths from 240 to 1920 px. Signed-in page checks, Paystack test round trip, provider refund, settlement and payout confirmation remain pending. Keep USD disabled. |

## Merchant settlement setup

- NGN collection and settlement through the existing UBA account, subject to checking the existing Paystack configuration.
- USD collection and settlement to the Growvelt corporate Zenith USD domiciliary account after the bank account is opened and Paystack approves it.
- Confirm the commercial agreement for marketplace collection and payout before enabling international instructor withdrawals. Paystack's merchant settlement and transfer recipient capabilities differ.

## Launch checks

- A learner sees the same USD amount throughout checkout and receipt, even if the exchange rate changes after order creation.
- Currency mismatches, duplicate payment events and expired quotes cannot enroll learners or create earnings incorrectly.
- NGN and USD are kept separate in gross sales, commission, earnings, fees, refund and payout reconciliation.
- Instructor payout requests can reserve only eligible earnings for the matching currency and verified destination.
- International instructor onboarding accurately communicates supported countries and currencies.
- Existing NGN purchases, subscriptions, refunds, discounts and withdrawal workflows pass regression tests.

## Provider references

- [Paystack international payments and Zenith USD settlement](https://support.paystack.com/en/articles/2130690)
- [Paystack supported currencies](https://paystack.com/docs/v2/api/supported-currencies)
- [Paystack transaction splits](https://support.paystack.com/en/articles/2132802)
- [Paystack transfer recipient currencies](https://paystack.com/docs/transfers/creating-transfer-recipients/)

## Sandbox withdrawals

Apply 20261217060000_test_usd_withdrawals.sql after reconciliation in the isolated database. Only synthetic destinations are used. The test harness sets a simulated route and verification status. No real destination, country or transfer provider is enabled. Run `node scripts/test-usd-preview-split.mjs` to check eligibility, reservation, approval, settlement and recovery after chargeback.

## Local USD preview

Apply the test quote migration in an isolated test database. Set NEXT_PUBLIC_TEST_USD_PREVIEW and PAYMENTS_TEST_USD_PREVIEW to true in a Paystack test build. Use an eligible test learner and published paid course. Selecting USD stores one replaceable test quote and hides payment controls. Switch back to NGN to purchase or apply a coupon. Run `node scripts/test-usd-preview-split.mjs` for the isolated database check.

Production uses a right-aligned NGN/USD switch. Selecting USD shows Coming soon. Switching back restores NGN controls. For isolated development checkout also apply 20261217040000_test_usd_orders.sql and 20261217050000_test_usd_reconciliation.sql and set PAYMENTS_TEST_USD_CHECKOUT=true with test credentials. Use the allowlisted learner and course. Check the payment return and signed webhook in both orders. Expect one sandbox enrollment, one capture and an owner-only receipt. No email, actual course entitlement or withdrawable balance is created.

The sandbox compares gross cents with the original net settlement plus fees. Full reversals zero both allocations and preserve the original capture. Simulated events do not move funds. A settlement difference requires review. Provider fee responsibility and refund settlement adjustments remain open.

The server requests the daily USD/NGN reference rate from [Frankfurter](https://frankfurter.dev/) with hourly revalidation. A preview lasts up to 15 minutes and expires at the latest four days after midnight UTC on the observation date. Missing, invalid, future or stale observations disable USD previews. This reference price does not guarantee a bank settlement rate.
