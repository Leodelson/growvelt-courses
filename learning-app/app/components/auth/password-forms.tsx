"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ActionButton } from "@/app/components/ui/action-button";
import { InlineFeedback } from "@/app/components/ui/inline-feedback";
import { TurnstileWidget } from "@/app/components/auth/turnstile-widget";
import { challengeError, verifyTurnstileToken } from "@/app/lib/auth/turnstile";
import { createClient } from "@/app/lib/supabase/browser";
import { learningAuthCallbackUrl } from "@/app/lib/site-urls.mjs";
import { useLanguage } from "@/app/components/language-provider";

export function ForgotPasswordForm() {
  const { t } = useLanguage();
  const [isBusy, setIsBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const pendingRef = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    pendingRef.current = true;
    setIsBusy(true);
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();

    const verification = await verifyTurnstileToken(turnstileToken, "password_recovery");
    if (!verification.ok) {
      if (turnstileToken) {
        setTurnstileToken(null);
        setTurnstileResetKey((value) => value + 1);
      }
      setMessage(verification.message);
      setIsBusy(false);
      pendingRef.current = false;
      return;
    }

    let failure: string | null = null;
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, { captchaToken: verification.captchaToken, redirectTo: learningAuthCallbackUrl(window.location.origin, "/reset-password") });
      failure = challengeError(error);
    } catch {
      failure = "We couldn't connect. Please try again.";
    }

    setTurnstileToken(null);
    setTurnstileResetKey((value) => value + 1);
    setMessage(failure ?? "");
    setSent(!failure);
    setIsBusy(false);
    pendingRef.current = false;
  }

  return <form className="auth-card" onSubmit={submit}>
    <div className="auth-card-heading"><p className="eyebrow">{t("auth.recoveryEyebrow")}</p><h1>{t("auth.forgotTitle")}</h1><p>{t("auth.forgotCopy")}</p></div>
    {sent ? <InlineFeedback variant="success"><strong>Check your email.</strong><p>If the address can receive a reset, recovery instructions are on their way. Check spam or junk folders too.</p></InlineFeedback> : <><label className="field-label"><span>{t("auth.email")} <span className="required-mark" aria-hidden="true">*</span></span><input name="email" type="email" autoComplete="email" required disabled={isBusy} /></label><TurnstileWidget action="password_recovery" onTokenChange={setTurnstileToken} resetKey={turnstileResetKey} />{message && <InlineFeedback variant="error">{message}</InlineFeedback>}<ActionButton className="button button-primary auth-submit" type="submit" isPending={isBusy} pendingLabel={t("auth.sendingRecovery")}>{t("auth.sendRecovery")}</ActionButton></>}
    <p className="auth-switch"><Link href="/sign-in">{t("auth.backSignIn")}</Link></p>
  </form>;
}

export function ResetPasswordForm() {
  const { t } = useLanguage();
  const [isReady, setIsReady] = useState<boolean | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pendingRef = useRef(false);

  useEffect(() => {
    const checkRecovery = async () => {
      try {
        const { data, error } = await createClient().auth.getClaims();
        setIsReady(Boolean(data?.claims) && !error);
      } catch {
        setIsReady(false);
      }
    };
    void checkRecovery();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmation = String(form.get("password_confirmation") ?? "");
    if (password !== confirmation) {
      setMessage("Your passwords do not match.");
      return;
    }

    pendingRef.current = true;
    setIsBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      await supabase.auth.signOut();
      window.location.assign("/sign-in?reset=complete");
    } catch {
      setMessage("This recovery link is no longer valid. Request another password reset.");
      setIsBusy(false);
      pendingRef.current = false;
    }
  }

  return <form className="auth-card" onSubmit={submit}>
    <div className="auth-card-heading"><p className="eyebrow">{t("auth.recoveryEyebrow")}</p><h1>{t("auth.resetTitle")}</h1><p>{t("auth.resetCopy")}</p></div>
    {isReady === null && <InlineFeedback variant="info">Checking your recovery link…</InlineFeedback>}
    {isReady === false && <InlineFeedback variant="error"><strong>This recovery link is unavailable.</strong><p>It may have expired or already been used.</p><Link className="auth-inline-link" href="/forgot-password">Request another reset</Link></InlineFeedback>}
    {isReady && <><label className="field-label"><span>{t("auth.newPassword")} <span className="required-mark" aria-hidden="true">*</span></span><input name="password" type="password" autoComplete="new-password" required minLength={8} disabled={isBusy} /></label><label className="field-label"><span>{t("auth.confirmNewPassword")} <span className="required-mark" aria-hidden="true">*</span></span><input name="password_confirmation" type="password" autoComplete="new-password" required minLength={8} disabled={isBusy} /></label>{message && <InlineFeedback variant="error">{message}</InlineFeedback>}<ActionButton className="button button-primary auth-submit" type="submit" isPending={isBusy} pendingLabel={t("auth.updatingPassword")}>{t("auth.updatePassword")}</ActionButton></>}
    <p className="auth-switch"><Link href="/sign-in">{t("auth.backSignIn")}</Link></p>
  </form>;
}
