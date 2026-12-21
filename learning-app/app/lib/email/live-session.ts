import "server-only";
import { createAdminClient } from "../supabase/admin";
import { learningAbsoluteUrl } from "../site-urls.mjs";
import { renderGrowveltEmail } from "./growvelt-email-template";
import { hasEmailCenterProviderHeadroom, readEmailCenterProviderUsage } from "./email-center-provider-usage";

export async function deliverSessionNotice(courseId: number, owner: string) {
  const key = process.env.RESEND_API_KEY;
  const usageKey = process.env.RESEND_MARKETING_API_KEY;
  if (!key || !usageKey) return "unconfigured";
  const {data, error} = await createAdminClient().rpc("claim_learning_session_email", {
    p_course: courseId, p_owner: owner,
  });
  if (error) throw new Error("Session notice unavailable");
  if (!data) return "no_batch";
  const recipients: string[] = data.recipients;
  const usage = await readEmailCenterProviderUsage({key: usageKey, request: fetch});
  if (!hasEmailCenterProviderHeadroom(usage) ||
      usage.daily.used + recipients.length > usage.daily.limit - 25 ||
      usage.monthly.used + recipients.length > usage.monthly.limit - 250) return "quota";

  const html = renderGrowveltEmail({
    baseUrl: learningAbsoluteUrl("/"), greeting: "there", title: data.title,
    paragraphs: [data.body],
    primaryAction: {label: "Open course questions", href: learningAbsoluteUrl("/dashboard/course-qa?course=" + courseId)},
    reason: "You received this update because you’re enrolled in this course on Growvelt.",
  });
  const response = await fetch("https://api.resend.com/emails/batch", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json",
      "Idempotency-Key": "learning-session-" + data.event },
    body: JSON.stringify(recipients.map(to => ({
      from: "Growvelt <no-reply@growvelt.com>", to: [to], reply_to: "support@growvelt.com",
      subject: data.title + " · " + data.body.split(" · ")[0].replace(/[\r\n]/g, " ").slice(0,100),
      html,
    }))),
  });
  if (!response.ok || (await response.json()).data?.length !== recipients.length)
    throw new Error("Session delivery unconfirmed");
  return "accepted";
}
