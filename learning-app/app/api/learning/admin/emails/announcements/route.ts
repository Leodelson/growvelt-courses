import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { isEmailOperator } from "@/app/lib/email/email-center-authorization";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { announcementLinks, maxTitle, maxBody, type AnnouncementLink } from "@/app/lib/learning/instructor-announcements";

function reply(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function fingerprint(parts: unknown[]) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function POST(request: Request) {
  if (!isLearningBrowserOrigin(request)) return reply({ error: "Request rejected." }, 403);
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user || !isEmailOperator(user)) return reply({ error: "Admin access required." }, 403);
  const admin = await client.rpc("is_growvelt_learning_admin");
  if (admin.error || admin.data !== true) return reply({ error: "Admin access required." }, 403);

  let input;
  try {
    input = await readBoundedJsonObject(request, 8192);
  } catch (err) {
    return reply({ error: "Invalid announcement." }, err instanceof JsonBodyError ? err.status : 400);
  }
  const { action, link } = input;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if ((action !== "review" && action !== "publish" && action !== "test") ||
      !title || title.length > maxTitle || !body || body.length > maxBody ||
      typeof link !== "string" || !Object.prototype.hasOwnProperty.call(announcementLinks, link)) {
    return reply({ error: "Check the title, message and destination." }, 400);
  }
  const href = announcementLinks[link as AnnouncementLink].href;
  const db = createAdminClient();
  const test = action === "test";
  let recipients = [user.id];
  if (!test) {
    // Never publish to a truncated page or accept recipient IDs from the browser.
    const result = await db.from("instructor_profiles").select("user_id", { count: "exact" })
      .eq("approval_status", "approved").limit(1000);
    if (result.error || !result.data || result.count !== result.data.length) {
      return reply({ error: "The full instructor list could not be verified." }, 503);
    }
    recipients = [...new Set<string>(result.data.map(row => row.user_id))].sort();
    if (!recipients.length) return reply({ error: "There are no approved instructors yet." }, 409);
  }
  const content = await fingerprint([title, body, href]);
  if (!test) {
    const review = await fingerprint([user.id, content, recipients]);
    if (action === "review") return reply({ review, count: recipients.length });
    if (input.review !== review) return reply({ error: "The announcement or audience changed. Review again." }, 409);
  }
  // A retry can insert missing notifications, never overwrite a read notification.
  const source_key = "instructor:" + (test ? "test:" : "all:") + content;
  const result = await db.from("learning_notifications").upsert(recipients.map(user_id => ({
    user_id, kind: "announcement", title: test ? "[Test] " + title : title, body, href, source_key,
  })), { onConflict: "user_id,source_key", ignoreDuplicates: true }).select("id");
  if (result.error || !result.data) return reply({ error: "Delivery could not be confirmed. Retry with the same text and link to avoid duplicates." }, 503);
  return reply({ inserted: result.data.length, count: recipients.length });
}
