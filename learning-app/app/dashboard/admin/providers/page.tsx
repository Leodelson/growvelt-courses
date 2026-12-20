import { BackLabel } from "@/app/components/back-label";
import Link from "next/link";
import { getRequestLocale } from "@/app/lib/i18n-server";
import { ReviewCollection } from "@/app/components/admin/review-collection";
import { reviewDate, reviewUi } from "@/app/lib/admin/review-presentation";
import styles from "@/app/components/admin/reviews.module.css";
import { ProviderVerificationReviewForm } from "@/app/components/admin/provider-verification-review-form";
import { getPendingProviderVerifications } from "@/app/lib/admin/provider-verifications";

export const metadata = { title: "Provider verification" };

export default async function ProviderVerificationQueuePage() {
  const requests = await getPendingProviderVerifications();
  const locale = await getRequestLocale(), ui=reviewUi[locale];
  return <section className={`admin-page section-shell ${styles.page}`}><Link className={styles.back} href="/dashboard/admin"><BackLabel>{ui.backHub}</BackLabel></Link><header className="admin-page-header admin-review-hero"><p className="eyebrow">Provider verification</p><h1>Review provider identity.</h1><p>Approve only after you have reviewed the organization’s submitted details. Approval can make a saved provider profile and verified identity visible under the existing public-provider rules.</p></header>{requests.length ? <div className="provider-verification-list"><ReviewCollection dated searchLabel={ui.findProvider} items={requests.map((request) => ({id:String(request.organization_id),title:request.organization_name,submittedAt:request.submitted_at,keywords:`${request.organization_slug} ${request.legal_name} ${request.contact_email}`,content:<article><header><p className="admin-status">Pending verification</p><h2>{request.organization_name}</h2><p>Handle: {request.organization_slug} · Submitted {reviewDate(request.submitted_at,locale)}</p></header><dl><div><dt>Registered/provider name</dt><dd>{request.legal_name}</dd></div><div><dt>Contact email</dt><dd>{request.contact_email}</dd></div><div><dt>Website</dt><dd>{request.website_url || "Not supplied"}</dd></div><div><dt>Submitted by</dt><dd>{request.submitted_by_name || request.submitted_by_email}</dd></div></dl><section><h3>Verification statement</h3><p>{request.verification_statement}</p></section><ProviderVerificationReviewForm organizationId={request.organization_id} /></article>}))} /></div> : <section className="admin-empty-state"><p className="eyebrow">All caught up</p><h2>No provider verification requests are pending.</h2><p>New requests will appear here after an organization owner submits their provider details.</p></section>}</section>;
}
