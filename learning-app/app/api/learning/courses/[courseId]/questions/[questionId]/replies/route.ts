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
    .select("id,title,slug,instructor_id").eq("id", courseId).maybeSingle();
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
  const isInstructor = course.instructor_id === user.id;
  if (!isInstructor) {
    if (question.learner_id !== user.id) return NextResponse.json({ error: "Question not found." }, { status: 404, headers: noStore });
    const { data: allowed, error } = await supabase.rpc("can_follow_up_learning_question", { p_question_id: questionId });
    if (error || !allowed) return NextResponse.json({ error: "You can reply after your instructor answers." }, { status: error ? 503 : 403, headers: noStore });
  }
  const recipientId = isInstructor ? question.learner_id : course.instructor_id;
  const { data: reply, error: replyError } = await supabase.from("learning_course_question_replies")
    .insert({ question_id: questionId, author_id: user.id, body }).select("id,body,created_at").single();
  if (replyError || !reply) return NextResponse.json({ error: "We could not post your reply. Please try again." }, { status: 503, headers: noStore });

  let emailSent = false;
  try {
    const admin = createAdminClient();
    const [{ data: recipientResult, error: recipientError }, { data: recipientProfile }, { data: senderProfile }] = await Promise.all([
      admin.auth.admin.getUserById(recipientId),
      admin.from("profiles").select("full_name").eq("id", recipientId).maybeSingle(),
      admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    ]);
    const { error } = await admin.from("learning_notifications").insert({
      user_id: recipientId,
      kind: "course",
      title: isInstructor ? "Your instructor replied" : "A learner replied",
      body: `${course.title}: ${body}`.slice(0, 500),
      href: isInstructor ? `/dashboard/my-learning/${encodeURIComponent(course.slug)}/questions#${encodeURIComponent(questionId)}`
        : `/dashboard/instructor/courses/${courseId}/questions#${encodeURIComponent(questionId)}`,
      source_key: `course-question-reply:${reply.id}`,
    });
    if (error) console.error("course_questions.reply_notification_failed", { code: error.code });

    const recipientEmail = recipientResult.user?.email;
    if (recipientError) console.error("course_questions.email_lookup_failed", { code: recipientError.name });
    if (recipientEmail) {
      const senderName = senderProfile?.full_name?.trim() || user.user_metadata?.full_name?.trim?.() || (isInstructor ? "Your instructor" : "A learner");
      const delivery = await sendCourseQuestionReplyEmail({
        recipient: recipientEmail,
        recipientName: recipientProfile?.full_name ?? recipientResult.user?.user_metadata?.full_name ?? null,
        recipientId,
        isInstructor,
        courseId,
        senderName,
        courseTitle: course.title,
        courseSlug: course.slug,
        questionId,
        replyId: reply.id,
        questionTitle: question.title,
        replyBody: body,
        appBaseUrl: learningAbsoluteUrl("/"),
      });
      emailSent = delivery === "sent";
      if (!emailSent) console.error("course_questions.reply_email_not_sent", { status: delivery });
    }
  } catch (error) {
    console.error("course_questions.reply_notification_failed", { message: error instanceof Error ? error.message : "unknown" });
  }

  return NextResponse.json({ reply: { ...reply, author_id: user.id, author_name: isInstructor ? "Instructor" : "Learner" }, email_sent: emailSent }, { status: 201, headers: noStore });
}
