import { NextResponse } from "next/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createClient } from "@/app/lib/supabase/server";

const bucket = "learning-course-resources";
const maxFileSize = 25 * 1024 * 1024;
const noStore = { "Cache-Control": "no-store" };
type Context = { params: Promise<{ courseId: string }> };

async function getAccess(courseId: number) {
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return { user: null, admin: null, course: null, instructor: false, enrolled: false };
  const admin = createAdminClient();
  const { data: course, error } = await admin.from("learning_courses").select("id,title,slug,instructor_id").eq("id", courseId).maybeSingle();
  if (error || !course) return { user, admin, course: null, instructor: false, enrolled: false };
  const instructor = course.instructor_id === user.id;
  if (instructor) return { user, admin, course, instructor, enrolled: false };
  const { data: enrollment } = await admin.from("enrollments").select("status").eq("course_id", courseId).eq("learner_id", user.id).in("status", ["active", "completed"]).maybeSingle();
  return { user, admin, course, instructor, enrolled: Boolean(enrollment) };
}

export async function GET(request: Request, { params }: Context) {
  const { courseId: rawCourseId } = await params;
  const courseId = Number(rawCourseId);
  if (!Number.isSafeInteger(courseId) || courseId <= 0) return NextResponse.json({ error: "Course not found." }, { status: 404, headers: noStore });
  const access = await getAccess(courseId);
  if (!access.user) return NextResponse.json({ error: "Sign in to view course materials." }, { status: 401, headers: noStore });
  if (!access.course || (!access.instructor && !access.enrolled)) return NextResponse.json({ error: "These materials are available to enrolled learners and the course instructor." }, { status: 403, headers: noStore });

  const requestedLessonId = new URL(request.url).searchParams.get("lesson_id");
  const courseWideOnly = new URL(request.url).searchParams.get("course_wide_only") === "true";
  let lessonId: number | null = null;
  if (requestedLessonId !== null) {
    lessonId = Number(requestedLessonId);
    if (!Number.isSafeInteger(lessonId) || lessonId <= 0) return NextResponse.json({ error: "Lesson not found." }, { status: 404, headers: noStore });
    const { data: lesson, error: lessonError } = await access.admin!.from("lessons").select("id,lesson_type").eq("id", lessonId).eq("course_id", courseId).maybeSingle();
    if (lessonError) return NextResponse.json({ error: "Course materials are temporarily unavailable." }, { status: 503, headers: noStore });
    if (!lesson || lesson.lesson_type !== "video") return NextResponse.json({ error: "Lesson not found." }, { status: 404, headers: noStore });
  }

  let resourcesQuery = access.admin!.from("learning_course_resources").select("id,file_name,display_title,file_size,created_at,storage_path,lesson_id").eq("course_id", courseId).order("created_at", { ascending: false });
  if (lessonId !== null) resourcesQuery = resourcesQuery.eq("lesson_id", lessonId);
  else if (courseWideOnly) resourcesQuery = resourcesQuery.is("lesson_id", null);
  let { data, error } = await resourcesQuery;
  if (error && lessonId === null) {
    const legacyQuery = await access.admin!.from("learning_course_resources").select("id,file_name,file_size,created_at,storage_path").eq("course_id", courseId).order("created_at", { ascending: false });
    data = legacyQuery.data?.map(resource => ({ ...resource, display_title: null, lesson_id: null })) ?? null;
    error = legacyQuery.error;
  }
  if (error) return NextResponse.json({ error: "Course materials are temporarily unavailable." }, { status: 503, headers: noStore });
  const resources = await Promise.all((data ?? []).map(async (resource) => {
    const { data: signed, error: signingError } = await access.admin!.storage.from(bucket).createSignedUrl(resource.storage_path, 10 * 60, { download: resource.file_name });
    return signingError || !signed ? null : { id: resource.id, file_name: resource.file_name, display_title: resource.display_title ?? null, file_size: Number(resource.file_size), created_at: resource.created_at, lesson_id: resource.lesson_id == null ? null : Number(resource.lesson_id), download_url: signed.signedUrl };
  }));
  return NextResponse.json({ resources: resources.filter((resource): resource is NonNullable<typeof resource> => resource !== null), can_manage: access.instructor }, { headers: noStore });
}

export async function POST(request: Request, { params }: Context) {
  const { courseId: rawCourseId } = await params;
  const courseId = Number(rawCourseId);
  if (!Number.isSafeInteger(courseId) || courseId <= 0) return NextResponse.json({ error: "Course not found." }, { status: 404, headers: noStore });
  const access = await getAccess(courseId);
  if (!access.user) return NextResponse.json({ error: "Sign in before sharing course materials." }, { status: 401, headers: noStore });
  if (!access.course || !access.instructor) return NextResponse.json({ error: "Only this course’s instructor can add materials." }, { status: 403, headers: noStore });

  const body = await request.json().catch(() => null) as { file_name?: unknown; display_title?: unknown; storage_path?: unknown; lesson_id?: unknown } | null;
  const fileName = typeof body?.file_name === "string" ? body.file_name.trim() : "";
  const displayTitle = typeof body?.display_title === "string" ? body.display_title.trim() : "";
  const storagePath = typeof body?.storage_path === "string" ? body.storage_path : "";
  let lessonId: number | null = null;
  if (body?.lesson_id !== undefined && body.lesson_id !== null) {
    lessonId = Number(body.lesson_id);
    if (!Number.isSafeInteger(lessonId) || lessonId <= 0) return NextResponse.json({ error: "Choose a lesson for this material." }, { status: 400, headers: noStore });
    const { data: lesson, error: lessonError } = await access.admin!.from("lessons").select("id,lesson_type").eq("id", lessonId).eq("course_id", courseId).maybeSingle();
    if (lessonError) return NextResponse.json({ error: "We couldn’t verify that lesson. Please try again." }, { status: 503, headers: noStore });
    if (!lesson || lesson.lesson_type !== "video") return NextResponse.json({ error: "Choose a video lesson in this course." }, { status: 400, headers: noStore });
  }
  const pathPattern = new RegExp(`^${courseId}/${access.user.id}/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.pdf$`, "i");
  if (!fileName || fileName.length > 180 || !/\.pdf$/i.test(fileName) || fileName.includes("/") || !pathPattern.test(storagePath)) return NextResponse.json({ error: "Choose a PDF file and try again." }, { status: 400, headers: noStore });
  if (!displayTitle || displayTitle.length > 120 || /[\u0000-\u001f\u007f]/.test(displayTitle)) return NextResponse.json({ error: "Enter a title of 1 to 120 characters for learners." }, { status: 400, headers: noStore });

  const directory = `${courseId}/${access.user.id}`;
  const fileId = storagePath.slice(directory.length + 1);
  const { data: objects, error: listError } = await access.admin!.storage.from(bucket).list(directory, { limit: 100, search: fileId });
  const object = objects?.find((item) => item.name === fileId);
  const actualSize = Number(object?.metadata?.size ?? 0);
  const actualType = object?.metadata?.mimetype;
  if (listError || !object || !actualSize || actualSize > maxFileSize || (actualType && actualType !== "application/pdf")) {
    return NextResponse.json({ error: "The PDF upload could not be verified. Please upload the file again." }, { status: 422, headers: noStore });
  }

  const lessonFields = lessonId === null ? {} : { lesson_id: lessonId };
  const { data: resource, error } = await access.admin!.from("learning_course_resources").insert({ course_id: courseId, instructor_id: access.user.id, file_name: fileName, display_title: displayTitle, storage_path: storagePath, file_size: actualSize, ...lessonFields }).select("id,file_name,display_title,file_size,created_at,storage_path").single();
  if (error || !resource) {
    await access.admin!.storage.from(bucket).remove([storagePath]);
    return NextResponse.json({ error: "We couldn’t save this course material. Please try again." }, { status: 503, headers: noStore });
  }
  const { data: signed } = await access.admin!.storage.from(bucket).createSignedUrl(resource.storage_path, 10 * 60, { download: resource.file_name });
  return NextResponse.json({ resource: { id: resource.id, file_name: resource.file_name, display_title: resource.display_title, file_size: Number(resource.file_size), created_at: resource.created_at, lesson_id: lessonId, download_url: signed?.signedUrl ?? null } }, { status: 201, headers: noStore });
}
