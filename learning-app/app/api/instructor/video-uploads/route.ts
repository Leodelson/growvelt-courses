import { createBunnyUpload, getBunnyUploadStatus } from "@/app/lib/instructor/bunny-upload";
import { getOwnInstructorCourse } from "@/app/lib/instructor/courses";
import { getBunnyLessonEmbed } from "@/app/lib/learning/bunny-pilot";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createClient } from "@/app/lib/supabase/server";

async function getDraftInstructor(courseId: number) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: approved } = await supabase.rpc("is_approved_growvelt_instructor");
  if (approved !== true || (await getOwnInstructorCourse(courseId))?.status !== "draft") return null;
  return user.id;
}

export async function GET(request: Request) {
  if (process.env.LEARNING_BUNNY_UPLOADS_ENABLED !== "true") return new Response(null, { status: 404 });
  const params = new URL(request.url).searchParams;
  const courseId = Number(params.get("courseId"));
  const videoId = params.get("videoId") ?? "";
  if (!Number.isSafeInteger(courseId) || courseId < 1 || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(videoId)) {
    return new Response(null, { status: 400 });
  }

  try {
    const instructorId = await getDraftInstructor(courseId);
    if (!instructorId) return new Response(null, { status: 403 });
    const { data, error } = await createAdminClient().from("learning_lesson_video_uploads")
      .select("library_id").eq("course_id", courseId).eq("instructor_id", instructorId).eq("video_id", videoId).maybeSingle();
    if (error) throw error;
    if (!data) return new Response(null, { status: 404 });
    const video = await getBunnyUploadStatus(String(data.library_id), videoId);
    return Response.json(video.status === "ready" ? { ...video, previewUrl: getBunnyLessonEmbed(videoId) } : video, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (process.env.LEARNING_BUNNY_UPLOADS_ENABLED !== "true") {
    return Response.json({ error: "Video uploads are unavailable." }, { status: 404 });
  }
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return Response.json({ error: "Upload must start in Growvelt." }, { status: 403 });
  }

  try {
    const { courseId, title } = await request.json().catch(() => ({})) ?? {};
    if (!Number.isSafeInteger(courseId) || courseId < 1 || typeof title !== "string" || !title.trim() || title.length > 160) {
      return Response.json({ error: "Provide a valid course and video title." }, { status: 400 });
    }

    const instructorId = await getDraftInstructor(courseId);
    if (!instructorId) {
      return Response.json({ error: "You can upload videos only to your own draft courses." }, { status: 403 });
    }

    const db = createAdminClient();
    const { data: reserved, error } = await db.rpc("reserve_learning_video_upload_start");
    if (error) throw error;
    if (reserved !== true) {
      return Response.json({ error: "Growvelt has reached today’s upload limit. Try again tomorrow." }, { status: 429 });
    }

    const upload = await createBunnyUpload(title.trim());
    const { error: recordError } = await db.from("learning_lesson_video_uploads").insert({
      video_id: upload.videoId,
      library_id: Number(upload.headers.LibraryId),
      course_id: courseId,
      instructor_id: instructorId,
    });
    if (recordError) throw recordError;
    return Response.json(upload, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Growvelt couldn’t start the upload. Please try again later." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  if (process.env.LEARNING_BUNNY_UPLOADS_ENABLED !== "true") {
    return Response.json({ error: "Video lesson saving is currently unavailable." }, { status: 404 });
  }
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return Response.json({ error: "Open the lesson in your Growvelt instructor workspace and try saving again." }, { status: 403 });
  }

  try {
    const { courseId, moduleId, lessonId, title, videoId, isPreview } = await request.json().catch(() => ({})) ?? {};
    if (!Number.isSafeInteger(courseId) || courseId < 1 || !Number.isSafeInteger(moduleId) || moduleId < 1 ||
      (lessonId !== null && (!Number.isSafeInteger(lessonId) || lessonId < 1)) ||
      typeof title !== "string" || title.trim().length < 2 || title.length > 160 ||
      typeof videoId !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(videoId) ||
      typeof isPreview !== "boolean") {
      return Response.json({ error: "Provide valid lesson details." }, { status: 400 });
    }

    const instructorId = await getDraftInstructor(courseId);
    if (!instructorId) return Response.json({ error: "Sign in as the approved instructor for this draft course to save the video." }, { status: 403 });
    const db = createAdminClient();
    const { data: upload, error } = await db.from("learning_lesson_video_uploads")
      .select("library_id").eq("course_id", courseId).eq("instructor_id", instructorId).eq("video_id", videoId).maybeSingle();
    if (error) throw error;
    if (!upload) return Response.json({ error: "This upload could not be found for this draft course." }, { status: 404 });
    const video = await getBunnyUploadStatus(String(upload.library_id), videoId);
    if (video.status !== "ready") {
      return Response.json({ error: "The video must finish processing before it can be saved." }, { status: 409 });
    }
    const { data: savedId, error: saveError } = await db.rpc("save_processed_learning_lesson_video", {
      p_instructor_id: instructorId, p_course_id: courseId, p_module_id: moduleId, p_lesson_id: lessonId,
      p_title: title.trim(), p_video_id: videoId, p_duration_seconds: video.durationSeconds, p_is_preview: isPreview,
    });
    if (saveError || !savedId) throw saveError ?? new Error("Missing saved lesson.");
    return Response.json({ lessonId: savedId }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    console.error("Bunny lesson save failed", typeof code === "string" && /^[A-Z0-9]{5,10}$/.test(code) ? code : "unexpected_error");
    return Response.json({ error: "Growvelt couldn’t save the video lesson. Please try again." }, { status: 503 });
  }
}
