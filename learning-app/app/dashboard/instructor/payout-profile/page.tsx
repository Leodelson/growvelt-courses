import { UsdComingSoon } from "@/app/components/learning/usd-coming-soon";
import { CourseBack } from "@/app/components/learning/course-back";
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
    <CourseBack href="/dashboard/instructor">Back to instructor workspace</CourseBack>
    <header className="instructor-earnings-hero"><p className="eyebrow">Payout profile</p><h1>Manage your payout destination.</h1><p>Add or review your verified bank destination here. To request a withdrawal, go to Earnings. Saving a destination does not release earnings or send a transfer.</p></header>
    <UsdComingSoon area="payout">
    {production && !liveProfileSetupEnabled && <section className={styles.guide} aria-labelledby="payout-live-status"><p className="eyebrow">Live payouts</p><h2 id="payout-live-status">Live bank setup is unavailable</h2><p>The previous account check used Paystack Test Mode, which cannot validate a real bank account. That attempt did not create a withdrawal.</p><p>Your Earnings balance is an accounting record; it does not mean money has been sent to your bank. You cannot submit a withdrawal request until Live bank setup is enabled.</p></section>}
    {activeTest && <section className="payout-profile-summary"><p className="eyebrow">Test recipient</p><h2>{activeTest.account_name}</h2><p>{activeTest.bank_name} · account ending in {activeTest.account_last4}</p><span>Development only · no transfer created</span></section>}
    {activeLive && <section className="payout-profile-summary"><p className="eyebrow">Saved Live destination</p><h2>{activeLive.account_name}</h2><p>{activeLive.bank_name} · account ending in {activeLive.account_last4}</p><span>Live Mode · no transfer created</span></section>}
    {!production && !activeTest && <section className={styles.guide}><p className="eyebrow">Development only</p><h2>No Test recipient saved</h2><p>Test Mode is available only outside the production site. It does not make earnings withdrawable or authorize a transfer.</p></section>}
    {!production && <PayoutProfileForm hasActiveProfile={Boolean(activeTest)} domain="test" />}
    {liveProfileSetupEnabled
      ? <PayoutProfileForm hasActiveProfile={Boolean(activeLive)} domain="live" />
      : !production && <section className={styles.guide}><p className="eyebrow">Live payout destination</p><h2>Live setup is not enabled</h2><p>No Live recipient can be created until production bank validation is configured.</p></section>}
    {visibleProfiles.filter((profile) => profile.status === "disabled").length > 0 && <section className="payout-profile-history"><h2>Profile history</h2><ul>{visibleProfiles.filter((profile) => profile.status === "disabled").map((profile) => <li key={profile.payout_profile_id}><span><strong>{profile.bank_name}</strong><small>Account ending in {profile.account_last4} · {profile.provider_domain === "test" ? "Development" : "Live"}</small></span><span>Disabled<small>{providerDate(profile.disabled_at)}</small></span></li>)}</ul></section>}
    {(!production || liveProfileSetupEnabled) && <section className={styles.guide} aria-labelledby="payout-guide-title"><h2 id="payout-guide-title">About payout setup</h2><details><summary>Does saving a destination send money?</summary><p>No. Saving a verified Paystack recipient only stores your payout destination. It is not a withdrawal request and does not reserve or transfer your earnings.</p></details><details><summary>Which bank details are needed?</summary><p>Use the Nigerian bank code shown in Paystack’s current bank list, not a SWIFT or BIC code, and your 10-digit account number. After validation, Growvelt retains bank metadata, your account name and the last four digits, not the full account number.</p></details><details><summary>What happens when I replace or disable a profile?</summary><p>Only your selected payout destination changes. Disabled profiles remain in your history. Disabling a destination does not delete your earnings or create a transfer.</p></details></section>}
    </UsdComingSoon>
  </section>;
}
