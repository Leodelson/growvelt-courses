import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { sendCourseQuestionReplyEmail } from "@/app/lib/email/instructor-notifications";
import { learningAbsoluteUrl } from "@/app/lib/site-urls.mjs";

export const maxDuration = 30;
const noStore = { "Cache-Control": "private, no-store" };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ courseId: string; questionId: string }> }) {
  if (!isLearningBrowserOrigin(request)) return new NextResponse(null, { status: 403 });
  const { courseId: rawCourseId, questionId } = await params;
  const courseId = Number(rawCourseId);
  if (!Number.isSafeInteger(courseId) || courseId < 1 || !uuidPattern.test(questionId)) {
    return NextResponse.json({ error: "Question not found." }, { status: 404, headers: noStore });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to answer this question." }, { status: 401, headers: noStore });
  const { data: course, error: courseError } = await supabase.from("learning_courses")
    .select("id,title,slug,instructor_id").eq("id", courseId).eq("instructor_id", user.id).maybeSingle();
  if (courseError || !course) return NextResponse.json({ error: "Course not found." }, { status: 404, headers: noStore });

  let input: Record<string, unknown>;
  try {
    input = await readBoundedJsonObject(request, 12 * 1024);
  } catch (error) {
    return NextResponse.json({ error: "Check your reply and try again." }, { status: error instanceof JsonBodyError ? error.status : 400, headers: noStore });
  }
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (body.length < 2 || body.length > 5000) return NextResponse.json({ error: "Replies must be between 2 and 5,000 characters." }, { status: 400, headers: noStore });

  const { data: question, error: questionError } = await supabase.from("learning_course_questions")
    .select("id,learner_id,title").eq("id", questionId).eq("course_id", courseId).maybeSingle();
  if (questionError || !question) return NextResponse.json({ error: "Question not found." }, { status: 404, headers: noStore });
  const { data: reply, error: replyError } = await supabase.from("learning_course_question_replies")
    .insert({ question_id: questionId, author_id: user.id, body }).select("id,body,created_at").single();
  if (replyError || !reply) return NextResponse.json({ error: "We could not post your reply. Please try again." }, { status: 503, headers: noStore });

  let emailSent = false;
  try {
    const admin = createAdminClient();
    const [{ data: learnerResult, error: learnerError }, { data: learnerProfile }, { data: instructorProfile }] = await Promise.all([
      admin.auth.admin.getUserById(question.learner_id),
      admin.from("profiles").select("full_name").eq("id", question.learner_id).maybeSingle(),
      admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);
    const { error } = await admin.from("learning_notifications").insert({
      user_id: question.learner_id,
      kind: "course",
      title: "Your instructor replied",
      body: `${course.title}: ${body}`.slice(0, 500),
      href: `/dashboard/my-learning/${encodeURIComponent(course.slug)}/questions#${encodeURIComponent(questionId)}`,
      source_key: `course-question-reply:${reply.id}`,
    });
    if (error) console.error("course_questions.learner_reply_notification_failed", { code: error.code });

    const learnerEmail = learnerResult.user?.email;
    if (learnerError) console.error("course_questions.learner_email_lookup_failed", { code: learnerError.name });
    if (learnerEmail) {
      const instructorName = instructorProfile?.full_name?.trim() || user.user_metadata?.full_name?.trim?.() || "Your instructor";
      const delivery = await sendCourseQuestionReplyEmail({
        recipient: learnerEmail,
        recipientName: learnerProfile?.full_name ?? learnerResult.user?.user_metadata?.full_name ?? null,
        learnerId: question.learner_id,
        instructorName,
        courseTitle: course.title,
        courseSlug: course.slug,
        questionId,
        replyId: reply.id,
        questionTitle: question.title,
        replyBody: body,
        appBaseUrl: learningAbsoluteUrl("/"),
      });
      emailSent = delivery === "sent";
      if (!emailSent) console.error("course_questions.learner_reply_email_not_sent", { status: delivery });
    }
  } catch (error) {
    console.error("course_questions.learner_reply_notification_failed", { message: error instanceof Error ? error.message : "unknown" });
  }

  return NextResponse.json({ reply: { ...reply, author_id: user.id, author_name: "Instructor" }, email_sent: emailSent }, { status: 201, headers: noStore });
}
