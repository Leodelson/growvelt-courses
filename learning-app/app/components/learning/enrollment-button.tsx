"use client";

import { UsdComingSoon } from "@/app/components/learning/usd-coming-soon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionButton } from "@/app/components/ui/action-button";
import { InlineFeedback } from "@/app/components/ui/inline-feedback";
import styles from "./enrollment-button.module.css";
import { createClient } from "@/app/lib/supabase/browser";

export function EnrollmentButton({ courseId, slug, isFree, isEnrolled, paidCheckoutEnabled = false, checkoutMode = "test", testCouponCheckoutEnabled = false }: { courseId: number; slug: string; isFree: boolean; isEnrolled: boolean; paidCheckoutEnabled?: boolean; checkoutMode?: "test" | "live"; displayedPrice?: string; testCouponCheckoutEnabled?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState("");
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [currency, setCurrency] = useState("NGN");
  const [usd, setUsd] = useState<{ usdCents: number; expiresAt: string } | null>(null);
  async function previewUsd() {
    setUsd(null);
    setPreviewing(true);
    setError(null);
    setCheckoutMessage(null);
    try {
      const response = await fetch("/api/payments/paystack/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, currency: "USD", previewOnly: true }),
      });
      const result = await response.json();
      if (!response.ok || result.previewOnly !== true || result.quote?.currency !== "USD") {
        throw new Error("Quote unavailable");
      }
      const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(result.quote.amountMinor / 100);
      if (result.testCheckout === true) setUsd({ usdCents: result.quote.amountMinor, expiresAt: result.quote.rate.expiresAt });
      const expiry = new Date(result.quote.rate.expiresAt).toLocaleString();
      setCheckoutMessage(`USD preview · ${amount} at ₦${result.quote.rate.ngnPerUsd} per dollar (Frankfurter, ${result.quote.rate.observedAt.slice(0, 10)}). Expires ${expiry}. ${result.testCheckout ? "Test only. No real charge or course access." : "Checkout uses NGN."}`);
    } catch {
      setError("A USD preview is unavailable for this course.");
    } finally {
      setPreviewing(false);
    }
  }
  if (isEnrolled) return <div className="enrollment-actions"><Link className="button button-primary" href={`/dashboard/my-learning/${encodeURIComponent(slug)}`}>Continue course</Link><Link className="text-link" href="/dashboard/my-learning">View in My Courses</Link></div>;
  if (!isFree && !paidCheckoutEnabled) return <><p className="enrollment-unavailable">Paid enrollment is not available yet.</p><UsdComingSoon area="checkout" /></>;
  async function enroll() {
    if (pending) return;
    setPending(true);
    setError(null);
    const { error: rpcError } = await createClient().rpc("enroll_in_free_learning_course", { p_course_id: courseId });
    setPending(false);
    if (rpcError) {
      setError("We couldn’t enroll you right now. Please try again.");
      return;
    }
    router.refresh();
  }
  async function purchase() {
    if (pending || previewing) return;
    if (currency === "USD" && (!usd || !(Date.parse(usd.expiresAt) > Date.now()))) {
      setError("Refresh the USD price before starting test checkout.");
      return;
    }
    setPending(true); setError(null); setCheckoutMessage(null);
    const normalizedCoupon = couponCode.trim();
    const requestKey = normalizedCoupon ? checkoutKey ?? crypto.randomUUID() : null;
    if (requestKey) setCheckoutKey(requestKey);
    const response = await fetch("/api/payments/paystack/initialize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId,
        ...(currency === "USD" ? { currency, ...usd } : {}),
        ...(normalizedCoupon && requestKey ? { couponCode: normalizedCoupon, checkoutKey: requestKey } : {}),
      }),
    }).catch(() => null);
    if (response?.status === 401) { window.location.assign(`/sign-in?next=${encodeURIComponent(`/dashboard/courses/${slug}`)}`); return; }
    const result = await response?.json().catch(() => null) as { authorizationUrl?: unknown; code?: string; outcome?: string; message?: unknown } | null;
    if (response?.ok && ["paid_and_enrolled", "already_paid", "already_processed"].includes(result?.outcome ?? "")) {
      setPending(false);
      setCheckoutMessage("Payment verified. Updating your course access…");
      router.refresh();
      return;
    }
    if (response?.status === 409 && result?.code === "purchase_pending" && typeof result.message === "string") {
      setPending(false);
      setCheckoutMessage(result.message);
      return;
    }
    if (!response?.ok || typeof result?.authorizationUrl !== "string") { if (response) setCheckoutKey(null); setPending(false); setError(typeof result?.message === "string" ? result.message : "Checkout could not be started. Please try again."); return; }
    window.location.assign(result.authorizationUrl);
  }
  if (!isFree) return <div className="enrollment-actions">
    {process.env.NODE_ENV === "production" || checkoutMode !== "test" || process.env.NEXT_PUBLIC_TEST_USD_PREVIEW !== "true" ? <UsdComingSoon area="checkout" /> : (
      <label className={styles.couponField}>
        <span>Course currency</span>
        <select value={currency} disabled={pending || previewing} onChange={(event) => {
          setCurrency(event.target.value);
          setError(null);
          setCheckoutMessage(null);
          if (event.target.value === "USD") void previewUsd();
        }}>
          <option value="NGN">NGN — Nigerian naira</option>
          <option value="USD" disabled={!!couponCode.trim()}>USD — US dollar (test)</option>
        </select>
        {couponCode.trim() && <small>Remove the coupon to preview USD.</small>}
      </label>
    )}
    {currency === "USD" ? <><button type="button" className="button" disabled={previewing || pending} onClick={previewUsd}>
      {previewing ? "Calculating…" : "Refresh USD preview"}
    </button>
    {usd && <ActionButton className="button button-primary" type="button" onClick={purchase}
      disabled={pending || previewing} isPending={pending} pendingLabel="Opening test checkout…">
      Test checkout · USD {(usd.usdCents / 100).toFixed(2)}
    </ActionButton>}
    </> : <>
    {checkoutMode === "test" && testCouponCheckoutEnabled && <label className={styles.couponField}>
      <span>Coupon code (optional)</span>
      <input
        autoComplete="off"
        maxLength={24}
        name="couponCode"
        onChange={(event) => { setCouponCode(event.target.value); setCheckoutKey(null); setCheckoutMessage(null); }}
        placeholder="Enter coupon code"
        value={couponCode}
      />
      <small>Any valid discount will be applied before you pay.</small>
    </label>}
    <ActionButton className="button button-primary" type="button" onClick={purchase} disabled={pending || previewing} isPending={pending} pendingLabel="Opening secure checkout…">Buy Course</ActionButton>
    <p className={`enrollment-unavailable ${styles.legalCopy}`}>By continuing, you agree to the <Link href="/terms-of-service">Terms</Link> and <Link href="/refund-policy">Refund Policy</Link>.</p>
    </>}
    {error && <InlineFeedback variant="error">{error}</InlineFeedback>}
    {checkoutMessage && <InlineFeedback>{checkoutMessage}</InlineFeedback>}
  </div>;
  return <div className="enrollment-actions"><ActionButton className="button button-primary" type="button" onClick={enroll} disabled={pending} isPending={pending} pendingLabel="Enrolling…">Enroll free</ActionButton>{error && <InlineFeedback variant="error">{error}</InlineFeedback>}</div>;
}
