"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionButton } from "@/app/components/ui/action-button";
import { InlineFeedback } from "@/app/components/ui/inline-feedback";

export type PublicTestSubscriptionPlan = {
  plan_id: string;
  name: string;
  description: string | null;
  amount_minor: number;
  currency: "NGN";
  billing_interval: "monthly";
  instructor_name: string;
  course_ids: number[];
  course_titles: string[];
};

export function SubscriptionPlanPurchase({ plan, privateTestCheckout = false, paymentDomain = "test" }: {
  plan: PublicTestSubscriptionPlan;
  privateTestCheckout?: boolean;
  paymentDomain?: "test" | "live";
}) {
  const router = useRouter();
  const descriptionId = useId();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  async function startCheckout() {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const requestId = crypto.randomUUID();
    const endpoint = privateTestCheckout
      ? "/api/payments/paystack/subscriptions/test-only/initialize"
      : paymentDomain === "live"
        ? "/api/payments/paystack/subscriptions/live/initialize"
        : "/api/payments/paystack/subscriptions/initialize";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: plan.plan_id, requestId }),
    }).catch(() => null);
    if (response?.status === 401) {
      router.push(`/sign-in?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    const result = await response?.json().catch(() => null) as { authorizationUrl?: unknown; message?: unknown } | null;
    if (!response?.ok || typeof result?.authorizationUrl !== "string") {
      setPending(false);
      setMessage(typeof result?.message === "string" ? result.message : "Subscription checkout could not be started. Please try again.");
      return;
    }
    window.location.assign(result.authorizationUrl);
  }

  const liveCheckout = !privateTestCheckout && paymentDomain === "live";
  const modeLabel = liveCheckout ? "Live" : "Test Mode";
  const description = plan.description?.trim() ?? "";
  const descriptionPreviewLength = 90;
  const hasLongDescription = description.length > descriptionPreviewLength;
  const previewBoundary = description.lastIndexOf(" ", descriptionPreviewLength);
  const descriptionPreview = hasLongDescription
    ? `${description.slice(0, previewBoundary > 60 ? previewBoundary : descriptionPreviewLength).trimEnd()}…`
    : description;

  return <article className="subscription-plan-offer">
    <p className="eyebrow">{privateTestCheckout ? "Private learner test · Test Mode" : `Optional monthly subscription · ${modeLabel}`}</p>
    <h3>{plan.name}</h3>
    {description ? <p id={descriptionId} className="subscription-plan-description">
      {descriptionExpanded || !hasLongDescription ? description : descriptionPreview}
      {hasLongDescription ? <> <button
        className="subscription-plan-description-toggle"
        type="button"
        aria-controls={descriptionId}
        aria-expanded={descriptionExpanded}
        onClick={() => setDescriptionExpanded((expanded) => !expanded)}
      >{descriptionExpanded ? "Show less" : "Read more"}</button></> : null}
    </p> : null}
    <p className="subscription-plan-price">{new Intl.NumberFormat("en-NG", { style: "currency", currency: plan.currency }).format(plan.amount_minor / 100)} <span>/ month</span></p>
    <p>By {plan.instructor_name}. Includes {plan.course_titles.join(", ")}. Your existing one-time course purchases stay separate.</p>
    <ActionButton className="button button-secondary" type="button" onClick={startCheckout} disabled={pending} isPending={pending} pendingLabel={`Opening secure ${modeLabel} checkout…`}>{liveCheckout ? "Subscribe" : `Subscribe · ${modeLabel}`}</ActionButton>
    {message ? <InlineFeedback variant="error">{message}</InlineFeedback> : null}
    <small>{liveCheckout
      ? "Paystack Live checkout. Recurring access starts only after Growvelt verifies the payment with Paystack and receives the signed provider event."
      : "Paystack Test Mode only. Recurring access starts only after a signed, independently verified payment confirmation. No live payment is started by this option."}</small>
  </article>;
}
