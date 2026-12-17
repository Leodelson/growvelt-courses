import { ownTestUsdOrder } from "@/app/lib/payments/test-usd-reconciliation";
import Link from "next/link";
import { CompanyPaymentReturnCheck } from "@/app/components/company/payment-return-check";
import { LearnerPaymentReturnCheck } from "@/app/components/payments/learner-payment-return-check";
import { getCompanyPaymentForManager } from "@/app/lib/company/payment-status";
import { resolvePaystackCallbackReference, type PaystackCallbackSearchParams } from "@/app/lib/payments/paystack-callback";
import { createClient } from "@/app/lib/supabase/server";
import { SubscriptionPaymentReturnCheck } from "@/app/components/learning/subscription-payment-return-check";

type PaymentStatus = { order_status: string; payment_status: string; course_slug: string | null; entitlement_active: boolean };
type SubscriptionPaymentStatus = { invoice_status: string; plan_name: string; paid_through: string; subscription_status: string; access_active: boolean; course_titles: string[] };
export const metadata = { title: "Payment status" };
export const dynamic = "force-dynamic";

export default async function PaystackCallbackPage({ searchParams }: { searchParams: Promise<PaystackCallbackSearchParams> }) {
  const reference = resolvePaystackCallbackReference(await searchParams);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user && reference?.startsWith("GL-") && process.env.PAYSTACK_MODE?.trim() === "test") {
    const order = await ownTestUsdOrder(reference, user.id);
    if (order) return <main className="payment-callback-page"><section className="auth-card payment-callback-card">
      <h1>{order.receipt ? "USD test receipt" : "Checking test payment"}</h1>
      <p>Course #{order.course} · USD {(order.cents / 100).toFixed(2)}</p>
      <p style={{ overflowWrap: "anywhere" }}>Reference {reference}</p>
      {order.status === "reversed" ? <p>This test payment was reversed.</p>
        : order.status === "disputed" ? <p>This test payment is under dispute.</p>
        : order.receipt ? <p>Test payment confirmed on {new Date(order.receipt.paid_at).toLocaleDateString("en-US")}.</p>
        : <LearnerPaymentReturnCheck key={reference} complete={false} reference={reference} />}
      <p>Sandbox only. No real charge or course access.</p>
      <Link href="/dashboard/my-learning">My Courses</Link>
    </section></main>;
  }
  if (reference?.startsWith("GS-")) {
    const statusFunction = process.env.PAYSTACK_MODE === "live"
      ? "get_own_learning_live_subscription_payment_status"
      : "get_own_learning_subscription_payment_status";
    const { data } = user ? await supabase.rpc(statusFunction, { p_reference: reference }) : { data: null };
    const status = (data as SubscriptionPaymentStatus[] | null)?.[0];
    const complete = status?.access_active === true;
    return <main className="payment-callback-page"><section className="auth-card payment-callback-card">
      <p className="eyebrow">SUBSCRIPTION PAYMENT STATUS</p>
      <h1>{complete ? "Your subscription access is ready." : "We’re confirming your subscription payment."}</h1>
      <p>{!user ? "Sign in to view this subscription payment." : complete ? `${status?.plan_name} is active through ${new Date(status.paid_through).toLocaleDateString("en-NG")}. Included courses are available in My Courses.` : status ? "We’ll keep checking for Paystack’s signed, independently verified confirmation. Please don’t pay again." : "We couldn’t find this subscription payment for the signed-in account."}</p>
      {user && status ? <SubscriptionPaymentReturnCheck key={reference} complete={complete} reference={reference} /> : null}
      <div className="auth-actions">
        {!user ? <Link className="button button-primary" href={`/sign-in?next=${encodeURIComponent(`/payments/paystack/callback?reference=${reference}`)}`}>Sign in</Link> : null}
        {user && (!status || complete) ? <Link className="button button-secondary" href="/dashboard/my-learning">My Courses</Link> : null}
      </div>
    </section></main>;
  }
  if (reference?.startsWith("CP-")) {
    const purchase = user ? await getCompanyPaymentForManager(reference, user.id) : null;
    const complete = purchase?.status === "paid";
    return <main className="payment-callback-page"><section className="auth-card payment-callback-card">
      <p className="eyebrow">PAYMENT STATUS</p>
      <h1>{complete ? "Company course purchase confirmed." : "We’re confirming your company payment."}</h1>
      <p>{!user ? "Sign in to view this company payment." : !purchase ? "This company payment is not available to your account." : complete ? `${purchase.seatCount} employee${purchase.seatCount === 1 ? "" : "s"} now have access to ${purchase.courseTitle}.` : "Your payment is being checked against Paystack. Please do not pay again."}</p>
      {user && purchase && !complete && <CompanyPaymentReturnCheck reference={reference} />}
      <div className="auth-actions">
        {!user ? <Link className="button button-primary" href={`/sign-in?next=${encodeURIComponent(`/payments/paystack/callback?reference=${reference}`)}`}>Sign in</Link> : null}
        <Link className="button button-secondary" href="/dashboard/company">Team Training</Link>
      </div>
    </section></main>;
  }
  const { data } = user && reference ? await supabase.rpc("get_own_paystack_learning_payment_status", { p_order_reference: reference }) : { data: null };
  const status = (data as PaymentStatus[] | null)?.[0];
  const complete = status?.order_status === "paid" && status.entitlement_active;
  return <main className="payment-callback-page"><section className="auth-card payment-callback-card">
    <p className="eyebrow">PAYMENT STATUS</p><h1>{complete ? "Course access is ready." : "We’re confirming your payment."}</h1>
    <p>{!user ? "Sign in to view this payment status." : complete ? "Growvelt verified the payment and added the course to My Courses." : status ? "We’ll keep checking for Paystack’s verified confirmation. Your course will appear in My Courses once it’s confirmed." : "We couldn’t find this payment for the signed-in account."}</p>
    {user && status && !complete && reference ? <LearnerPaymentReturnCheck key={reference} complete={complete} reference={reference} /> : null}
    <div className="auth-actions">
      {!user ? <Link className="button button-primary" href={`/sign-in?next=${encodeURIComponent(reference ? `/payments/paystack/callback?reference=${reference}` : "/payments/paystack/callback")}`}>Sign in</Link> : complete && status?.course_slug ? <Link className="button button-primary" href={`/dashboard/my-learning/${encodeURIComponent(status.course_slug)}`}>Open course</Link> : null}
      {user && (!status || complete) ? <Link className="button button-secondary" href="/dashboard/my-learning">My Courses</Link> : null}
    </div>
  </section></main>;
}
