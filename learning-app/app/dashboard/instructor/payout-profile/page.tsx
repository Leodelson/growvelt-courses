import Link from "next/link";
import { redirect } from "next/navigation";
import { isApprovedInstructor } from "@/app/lib/instructor/authorization";
import { getOwnInstructorPayoutProfiles } from "@/app/lib/instructor/payout-profile";
import { PayoutProfileForm } from "@/app/components/instructor/payout-profile-form";

import { providerDate } from "@/app/lib/instructor/provider-workspaces";
import styles from "@/app/components/instructor/provider-workspaces.module.css";

export const metadata = { title: "Instructor payout profile" };

export default async function InstructorPayoutProfilePage() {
  if (!await isApprovedInstructor()) redirect("/teach/application");
  const profiles = await getOwnInstructorPayoutProfiles();
  const production = process.env.NODE_ENV === "production";
  const activeTest = production ? undefined : profiles.find((profile) => profile.status === "active" && profile.provider_domain === "test");
  const activeLive = profiles.find((profile) => profile.status === "active" && profile.provider_domain === "live");
  const liveProfileSetupEnabled = process.env.LEARNING_LIVE_PAYOUT_PROFILE_SETUP_ENABLED === "true";
  const visibleProfiles = profiles.filter((profile) => !production || profile.provider_domain === "live");
  return <section className={`instructor-earnings-page section-shell ${styles.page}`}>
    <Link className={styles.back} href="/dashboard/instructor">← Back to instructor workspace</Link>
    <header className="instructor-earnings-hero"><p className="eyebrow">Payout profile</p><h1>Manage your payout destination.</h1><p>Adding a bank destination does not release earnings or send a transfer. Instructors cannot request a withdrawal from this page yet.</p></header>
    {production && !liveProfileSetupEnabled && <section className={styles.guide} aria-labelledby="payout-live-status"><p className="eyebrow">Live payouts</p><h2 id="payout-live-status">Withdrawals are not available yet</h2><p>The bank form previously shown on this page was connected to Paystack Test Mode, so it could not validate a real Ecobank account. Test validation is now hidden on the production site. That failed attempt did not create a withdrawal.</p><p>The amount marked available on Earnings is an accounting record, not money already sent or a self-service cash balance. Live bank validation and instructor withdrawal requests still need to be enabled.</p></section>}
    {activeTest && <section className="payout-profile-summary"><p className="eyebrow">Test recipient</p><h2>{activeTest.account_name}</h2><p>{activeTest.bank_name} · account ending in {activeTest.account_last4}</p><span>Development only · no transfer created</span></section>}
    {activeLive && <section className="payout-profile-summary"><p className="eyebrow">Saved Live destination</p><h2>{activeLive.account_name}</h2><p>{activeLive.bank_name} · account ending in {activeLive.account_last4}</p><span>Live Mode · no transfer created</span></section>}
    {!production && !activeTest && <section className={styles.guide}><p className="eyebrow">Development only</p><h2>No Test recipient saved</h2><p>Test Mode is available only outside the production site. It does not make earnings withdrawable or authorize a transfer.</p></section>}
    {!production && <PayoutProfileForm hasActiveProfile={Boolean(activeTest)} domain="test" />}
    {liveProfileSetupEnabled
      ? <PayoutProfileForm hasActiveProfile={Boolean(activeLive)} domain="live" />
      : !production && <section className={styles.guide}><p className="eyebrow">Live payout destination</p><h2>Live setup is not enabled</h2><p>No Live recipient can be created until production bank validation is configured.</p></section>}
    {visibleProfiles.filter((profile) => profile.status === "disabled").length > 0 && <section className="payout-profile-history"><h2>Profile history</h2><ul>{visibleProfiles.filter((profile) => profile.status === "disabled").map((profile) => <li key={profile.payout_profile_id}><span><strong>{profile.bank_name}</strong><small>Account ending in {profile.account_last4} · {profile.provider_domain === "test" ? "Development" : "Live"}</small></span><span>Disabled<small>{providerDate(profile.disabled_at)}</small></span></li>)}</ul></section>}
    {(!production || liveProfileSetupEnabled) && <section className={styles.guide} aria-labelledby="payout-guide-title"><h2 id="payout-guide-title">About payout setup</h2><details><summary>Does saving a destination send money?</summary><p>No. Saving a verified Paystack recipient only stores the payout destination. It is not a withdrawal request and does not reserve or transfer earnings.</p></details><details><summary>Which bank details are needed?</summary><p>Use the Nigerian bank code shown in Paystack’s current bank list, not a SWIFT or BIC code, and the 10-digit account number. After validation, Growvelt retains bank metadata, the account name and the last four digits, not the full account number.</p></details><details><summary>What happens when I replace or disable a profile?</summary><p>Only the selected payout destination changes. Disabled profiles remain in history. Disabling a destination does not delete earnings or create a transfer.</p></details></section>}
  </section>;
}
