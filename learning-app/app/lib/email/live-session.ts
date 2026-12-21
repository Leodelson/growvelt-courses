import "server-only";
import { createAdminClient } from "../supabase/admin";
import { learningAbsoluteUrl } from "../site-urls.mjs";
import { renderGrowveltEmail } from "./growvelt-email-template";
import { hasEmailCenterProviderHeadroom, readEmailCenterProviderUsage } from "./email-center-provider-usage";

export async function deliverSessionNotice(courseId: number, owner: string) {
  const key = process.env.RESEND_API_KEY;
  const usageKey = process.env.RESEND_MARKETING_API_KEY;
  if (!key || !usageKey) return "unconfigured";
  const db = createAdminClient();
  const {data, error} = await db.rpc("claim_learning_session_email", {
    p_course: courseId, p_owner: owner,
  });
  if (error) throw new Error("Session notice unavailable");
  if (!data) return "no_batch";
  let state = "usage_failed";
  try {
    const recipients: string[] = data.recipients;
    const usage = await readEmailCenterProviderUsage({key: usageKey, request: (url, init) => fetch(url, init)});
    if (!hasEmailCenterProviderHeadroom(usage) ||
        usage.daily.used + recipients.length > usage.daily.limit - 25 ||
        usage.monthly.used + recipients.length > usage.monthly.limit - 250) { state = "quota"; return state; }

    state = "render_failed";
    const html = renderGrowveltEmail({
      baseUrl: learningAbsoluteUrl("/"), greeting: "there", title: data.title,
      paragraphs: data.title === "Live session cancelled"
        ? [data.body]
        : [data.body, "Join your instructor live to ask questions and get feedback on your coursework."],
      primaryAction: {label: "Open course questions", href: learningAbsoluteUrl("/dashboard/course-qa?course=" + courseId)},
      reason: "You received this update because you’re enrolled in this course on Growvelt.",
    });
    const messages = recipients.map(to => ({
        from: "Growvelt <no-reply@growvelt.com>", to: [to], reply_to: "support@growvelt.com",
        subject: data.title + " · " + data.body.split(" · ")[0].replace(/[\r\n]/g, " ").slice(0,100),
        html,
    }));
    const single = messages.length === 1;
    state = "send_failed";
    const response = await fetch(single ? "https://api.resend.com/emails" : "https://api.resend.com/emails/batch", {
      // Workers supports manual redirects. Reject non-2xx below without forwarding credentials.
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json",
        "Idempotency-Key": "learning-session-" + data.event },
      body: JSON.stringify(single ? messages[0] : messages),
    });
    if (!response.ok) {
      state = "rejected";
      return state;
    }
    const receipt = await response.json();
    if (single ? !receipt?.id : receipt?.data?.length !== messages.length) return state;
    state = "accepted";
    return state;
  } finally {
    const result = await db.rpc("record_learning_session_email", {p_event:data.event, p_state:state});
    if (result.error) console.error("learning.session_status_failed", {state});
  }
}
