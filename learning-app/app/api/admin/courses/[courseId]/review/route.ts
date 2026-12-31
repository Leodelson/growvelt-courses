import { NextResponse } from "next/server";
import { sendCoursePublishedEmail } from "@/app/lib/email/instructor-notifications";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { learningAuthResponseOrigin } from "@/app/lib/site-urls.mjs";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createClient } from "@/app/lib/supabase/server";

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  if (!isLearningBrowserOrigin(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const courseId = Number((await params).courseId);
  if (!Number.isSafeInteger(courseId) || courseId < 1) return NextResponse.json({ code: "invalid_review" }, { status: 400 });

  let body: Record<string, unknown>;
  try {
    body = await readBoundedJsonObject(request, 16 * 1024);
  } catch (error) {
    return NextResponse.json({ code: "invalid_review" }, { status: error instanceof JsonBodyError ? error.status : 400 });
  }
  const { decision } = body;
  const note = typeof body.reviewNote === "string" ? body.reviewNote.trim() : "";
  if ((decision !== "published" && decision !== "returned") || note.length > 2000 || (decision === "returned" && note.length < 2)) {
    return NextResponse.json({ code: "invalid_review" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  // The existing RPC enforces admin access and serializes the review decision.
  const { data, error } = await supabase.rpc("review_learning_course", { p_course_id: courseId, p_decision: decision, p_review_note: note || null });
  if (error?.code === "P7301") return NextResponse.json({ code: "seller_unavailable" }, { status: 409 });
  if (error) return NextResponse.json({ code: "review_unavailable" }, { status: error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 409 });

  let notification = "not_applicable";
  if (decision === "published" && Array.isArray(data) && data[0]?.review_status === "published") {
    notification = "failed";
    try {
      const admin = createAdminClient();
      const { data: course } = await admin.from("learning_courses").select("title,instructor_id,company_test_mode_only").eq("id", courseId).eq("status", "published").maybeSingle();
      if (course?.company_test_mode_only) {
        notification = "not_applicable";
      } else if (course?.instructor_id) {
        const { data: profile } = await admin.from("profiles").select("email,full_name").eq("id", course.instructor_id).maybeSingle();
        if (profile?.email) notification = await sendCoursePublishedEmail({
          recipient: profile.email, recipientName: profile.full_name, instructorId: course.instructor_id,
          courseId, title: course.title, appBaseUrl: learningAuthResponseOrigin(request.url),
        });
      }
    } catch {
      console.error("course.publication_notification_failed", { courseId });
    }
  }
  return NextResponse.json({ notification });
}
