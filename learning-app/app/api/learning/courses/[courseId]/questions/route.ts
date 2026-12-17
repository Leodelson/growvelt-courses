import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { sendCourseQuestionEmail } from "@/app/lib/email/instructor-notifications";
import { learningAbsoluteUrl } from "@/app/lib/site-urls.mjs";

export const maxDuration = 30;
const noStore = { "Cache-Control": "private, no-store" };

type RouteContext = { params: Promise<{ courseId: string }> };

function parseCourseId(value: string) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function GET(_request: Request, { params }: RouteContext) {
  const courseId = parseCourseId((await params).courseId);
  if (!courseId) return NextResponse.json({ error: "Course not found." }, { status: 404, headers: noStore });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to view Course Questions." }, { status: 401, headers: noStore });

  const { data: course, error: courseError } = await supabase.from("learning_courses")
    .select("id,title,slug,instructor_id").eq("id", courseId).maybeSingle();
  if (courseError || !course) return NextResponse.json({ error: "Course not found." }, { status: 404, headers: noStore });
  const isInstructor = course.instructor_id === user.id;
  if (!isInstructor) {
    const { data, error } = await supabase.rpc("get_own_learning_enrollment_state", { p_course_id: courseId });
    const enrollment = Array.isArray(data) ? data[0] as { is_enrolled?: boolean } | undefined : undefined;
    if (error) return NextResponse.json({ error: "We could not verify your course access." }, { status: 503, headers: noStore });
    if (!enrollment?.is_enrolled) return NextResponse.json({ error: "Enroll in this course to view its questions." }, { status: 403, headers: noStore });
  }

  const questionQuery = supabase.from("learning_course_questions")
    .select("id,course_id,learner_id,title,body,created_at")
    .eq("course_id", courseId);
  if (!isInstructor) questionQuery.eq("learner_id", user.id);
  const { data: questions, error: questionsError } = await questionQuery.order("created_at", { ascending: false }).limit(50);
  if (questionsError) return NextResponse.json({ error: "Course questions are temporarily unavailable." }, { status: 503, headers: noStore });

  const questionIds = (questions ?? []).map((question) => question.id);
  const { data: replies, error: repliesError } = questionIds.length
    ? await supabase.from("learning_course_question_replies").select("id,question_id,author_id,body,created_at")
      .in("question_id", questionIds).order("created_at", { ascending: false }).limit(200)
    : { data: [], error: null };
  if (repliesError) return NextResponse.json({ error: "Course questions are temporarily unavailable." }, { status: 503, headers: noStore });

  const authorIds = [...new Set([...(questions ?? []).map((question) => question.learner_id), ...(replies ?? []).map((reply) => reply.author_id)])];
  let names = new Map<string, string>();
  if (authorIds.length) {
    try {
      const admin = createAdminClient();
      const { data: profiles } = await admin.from("profiles").select("id,full_name").in("id", authorIds);
      names = new Map((profiles ?? []).filter((profile) => typeof profile.full_name === "string" && profile.full_name.trim())
        .map((profile) => [profile.id, profile.full_name.trim()]));
    } catch (error) {
      console.error("course_questions.profile_names_unavailable", { message: error instanceof Error ? error.message : "unknown" });
    }
  }

  const repliesByQuestion = new Map<string, Array<Record<string, unknown>>>();
  for (const reply of replies ?? []) {
    const list = repliesByQuestion.get(reply.question_id) ?? [];
    list.push({ id: reply.id, author_id: reply.author_id, mine: reply.author_id === user.id, author_name: names.get(reply.author_id) ?? (reply.author_id === course.instructor_id ? "Instructor" : "Learner"), body: reply.body, created_at: reply.created_at });
    repliesByQuestion.set(reply.question_id, list);
  }

  return NextResponse.json({
    course: { id: course.id, title: course.title, slug: course.slug },
    is_instructor: isInstructor,
    viewer_id: user.id,
    questions: (questions ?? []).map((question) => ({
      id: question.id, learner_id: question.learner_id, mine: question.learner_id === user.id,
      author_name: names.get(question.learner_id) ?? (question.learner_id === user.id ? "You" : "Learner"),
      title: question.title, body: question.body, created_at: question.created_at,
      replies: (repliesByQuestion.get(question.id) ?? []).sort((left, right) => Date.parse(String(left.created_at)) - Date.parse(String(right.created_at))),
    })),
  }, { headers: noStore });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!isLearningBrowserOrigin(request)) return new NextResponse(null, { status: 403 });
  const courseId = parseCourseId((await params).courseId);
  if (!courseId) return NextResponse.json({ error: "Course not found." }, { status: 404, headers: noStore });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to ask a question." }, { status: 401, headers: noStore });

  let input: Record<string, unknown>;
  try {
    input = await readBoundedJsonObject(request, 12 * 1024);
  } catch (error) {
    return NextResponse.json({ error: "Check your question and try again." }, { status: error instanceof JsonBodyError ? error.status : 400, headers: noStore });
  }
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (title.length < 5 || title.length > 160 || body.length < 20 || body.length > 5000) {
    return NextResponse.json({ error: "Add a short title and a question between 20 and 5,000 characters." }, { status: 400, headers: noStore });
  }

  const { data: course, error: courseError } = await supabase.from("learning_courses")
    .select("id,title,instructor_id").eq("id", courseId).maybeSingle();
  if (courseError || !course) return NextResponse.json({ error: "Course not found." }, { status: 404, headers: noStore });
  if (course.instructor_id === user.id) return NextResponse.json({ error: "Instructors answer questions from their Student Questions inbox." }, { status: 403, headers: noStore });
  const { data: enrollmentRows, error: enrollmentError } = await supabase.rpc("get_own_learning_enrollment_state", { p_course_id: courseId });
  const enrollment = Array.isArray(enrollmentRows) ? enrollmentRows[0] as { is_enrolled?: boolean } | undefined : undefined;
  if (enrollmentError) return NextResponse.json({ error: "We could not verify your course access." }, { status: 503, headers: noStore });
  if (!enrollment?.is_enrolled) return NextResponse.json({ error: "Enroll in this course before asking a question." }, { status: 403, headers: noStore });

  const { data: question, error: insertError } = await supabase.from("learning_course_questions")
    .insert({ course_id: courseId, learner_id: user.id, title, body })
    .select("id,title,body,created_at").single();
  if (insertError || !question) return NextResponse.json({ error: "We could not post your question. Please try again." }, { status: 503, headers: noStore });

  let emailSent = false;
  try {
    const admin = createAdminClient();
    const [{ data: instructorResult }, { data: learnerProfile }, { data: instructorProfile }] = await Promise.all([
      admin.auth.admin.getUserById(course.instructor_id),
      admin.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
      admin.from("profiles").select("full_name").eq("id", course.instructor_id).maybeSingle(),
    ]);
    const instructorEmail = instructorResult.user?.email;
    const learnerName = learnerProfile?.full_name?.trim() || user.user_metadata?.full_name?.trim?.() || "A learner";
    const { error: notificationError } = await admin.from("learning_notifications").insert({
      user_id: course.instructor_id,
      kind: "course",
      title: "New course question",
      body: `${learnerName}: ${question.title}`.slice(0, 500),
      href: `/dashboard/instructor/courses/${courseId}/questions#${encodeURIComponent(question.id)}`,
      source_key: `course-question:${question.id}`,
    });
    if (notificationError) console.error("course_questions.in_app_notification_failed", { code: notificationError.code });

    if (instructorEmail) {
      const delivery = await sendCourseQuestionEmail({
        recipient: instructorEmail,
        recipientName: instructorProfile?.full_name ?? instructorResult.user?.user_metadata?.full_name ?? null,
        instructorId: course.instructor_id,
        learnerName,
        courseTitle: course.title,
        courseId,
        questionId: question.id,
        questionTitle: question.title,
        questionBody: question.body,
        appBaseUrl: learningAbsoluteUrl("/"),
      });
      emailSent = delivery === "sent";
    }
  } catch (error) {
    console.error("course_questions.instructor_notification_failed", { message: error instanceof Error ? error.message : "unknown" });
  }

  return NextResponse.json({ id: question.id, email_sent: emailSent }, { status: 201, headers: noStore });
}
