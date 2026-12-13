import "server-only";
import { after } from "next/server";
import { getLearningOrigin, learningAbsoluteUrl } from "../site-urls.mjs";
import { renderGrowveltEmail } from "./growvelt-email-template";

export function scheduleLessonReportReceipt(caseId: string, email: string, name: unknown) {
  const greeting = typeof name === "string" ? name.trim().split(/\s+/)[0] || "there" : "there";
  try {
    after(async () => {
      try {
        const key = process.env.RESEND_API_KEY;
        if (!key) {
          console.error("lesson_report.receipt_not_configured");
          return;
        }
        const subject = "We’ve received your lesson report";
        const html = renderGrowveltEmail({
          baseUrl: getLearningOrigin(),
          greeting,
          title: subject,
          paragraphs: [
            "Thank you for bringing this to our attention. The Growvelt team will review your report.",
            "Watch the notification bell in your Growvelt dashboard for our reply. Select View details to read the full conversation.",
          ],
          primaryAction: { label: "View your report", href: learningAbsoluteUrl("/dashboard/support/" + encodeURIComponent(caseId)) },
          reason: "You received this email because you reported a lesson on Growvelt.",
        });
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `learning-lesson-report-${caseId}` },
          body: JSON.stringify({
            from: "Growvelt <no-reply@growvelt.com>", to: [email], reply_to: "support@growvelt.com", subject, html,
            tags: [{ name: "product", value: "learning" }, { name: "category", value: "lesson_report_receipt" }],
          }),
        });
        await response.body?.cancel();
        if (!response.ok) console.error("lesson_report.receipt_rejected", response.status);
      } catch {
        console.error("lesson_report.receipt_failed");
      }
    });
  } catch {
    console.error("lesson_report.receipt_schedule_failed");
  }
}
