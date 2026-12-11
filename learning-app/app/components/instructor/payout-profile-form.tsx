"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ActionButton } from "@/app/components/ui/action-button";
import { ConfirmationDialog } from "@/app/components/ui/confirmation-dialog";

type Props = { hasActiveProfile: boolean; domain?: "test" | "live" };

export function PayoutProfileForm({ hasActiveProfile, domain = "test" }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);
  const [operation, setOperation] = useState<"validate" | "disable">("validate");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const accountNumber = String(form.get("accountNumber") ?? "").trim();
    const bankCode = String(form.get("bankCode") ?? "").trim();
    setOperation("validate"); setPending(true); setMessage(null); setError(false);
    try {
      const response = await fetch("/api/instructor/payout-profile", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountNumber, bankCode, domain }) });
      const result = await response.json().catch(() => ({})) as { code?: string };
      if (!response.ok) throw new Error(result.code ?? "unavailable");
      setMessage(`Your ${domain === "live" ? "Live" : "Test-mode"} payout profile is saved. Only masked account details are retained.`);
      formElement.reset(); router.refresh();
    } catch (cause) {
      setError(true);
      const code = cause instanceof Error ? cause.message : "unavailable";
      setMessage(code === "test_mode_payout_profiles_unavailable"
        ? "Test-mode bank validation is disabled on the live site. Reload this page; no withdrawal was created."
        : code === "live_payout_setup_disabled"
          ? "Live bank validation is not available yet. No bank details were saved and no payout was created."
          : "Paystack could not confirm those bank details. This does not mean a withdrawal was created. Check the bank code against Paystack’s current bank list, then try again when Live bank validation is available.");
    }
    finally { setPending(false); }
  }
  async function disable() {
    if (pending) return;
    setOperation("disable"); setPending(true); setMessage(null); setError(false);
    try {
      const response = await fetch(`/api/instructor/payout-profile?domain=${domain}`, { method: "DELETE", credentials: "same-origin" });
      if (!response.ok) throw new Error("unavailable");
      setMessage(`The ${domain === "live" ? "Live" : "Test-mode"} payout profile is disabled. No transfer was created.`); router.refresh();
    } catch { setError(true); setMessage("The profile could not be disabled safely."); }
    finally { setPending(false); setConfirmDisable(false); }
  }
  return <section className="payout-profile-panel">
    <header><p className="eyebrow">{domain === "live" ? "Live payout destination" : "Test-mode recipient"}</p><h2>{hasActiveProfile ? "Replace payout profile" : "Add payout profile"}</h2><p>Account validation uses Paystack {domain === "live" ? "Live Mode" : "Test Mode"}. Growvelt retains only bank metadata, the account name, and the last four digits. Saving a destination does not release earnings or start a transfer.</p></header>
    <form className="payout-profile-form" onSubmit={submit}>
      <label className="course-field"><span className="field-label">Paystack bank code (not SWIFT/BIC) <span className="required-mark" aria-hidden="true">*</span></span><input name="bankCode" inputMode="numeric" pattern="[A-Za-z0-9_-]{2,32}" maxLength={32} required /><span>Enter your Nigerian bank’s Paystack/NIBSS bank code. Do not enter a SWIFT or BIC code.</span></label>
      <label className="course-field"><span className="field-label">Account number <span className="required-mark" aria-hidden="true">*</span></span><input name="accountNumber" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} required /><span>Only the last four digits are retained after validation.</span></label>
      <ActionButton className="button button-primary" type="submit" disabled={pending} isPending={pending && operation === "validate"} pendingLabel="Validating…">{hasActiveProfile ? "Replace recipient" : "Validate recipient"}</ActionButton>
    </form>
    {hasActiveProfile && <button className="button button-secondary" type="button" onClick={() => setConfirmDisable(true)} disabled={pending}>Disable current profile</button>}
    {confirmDisable && <ConfirmationDialog title={`Disable the current ${domain === "live" ? "Live" : "Test"} recipient?`} description={<p>This disables the current payout destination. No transfer is created and your earnings are unchanged.</p>} confirmLabel="Disable recipient" pendingLabel="Disabling…" tone="danger" isPending={pending} onCancel={() => !pending && setConfirmDisable(false)} onConfirm={disable} />}
    {message && <p className={error ? "payout-profile-feedback is-error" : "payout-profile-feedback"} role="status">{message}</p>}
  </section>;
}
