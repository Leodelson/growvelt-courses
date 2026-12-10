import { NextResponse } from "next/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createClient } from "@/app/lib/supabase/server";

type Context = { params: Promise<{ courseId: string; resourceId: string }> };

export async function DELETE(_request: Request, { params }: Context) {
  const { courseId: rawCourseId, resourceId } = await params;
  const courseId = Number(rawCourseId);
  if (!Number.isSafeInteger(courseId) || courseId <= 0 || !/^[0-9a-f-]{36}$/i.test(resourceId)) return NextResponse.json({ error: "Material not found." }, { status: 404 });
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in before removing course materials." }, { status: 401 });
  const admin = createAdminClient();
  const { data: course } = await admin.from("learning_courses").select("instructor_id").eq("id", courseId).maybeSingle();
  if (course?.instructor_id !== user.id) return NextResponse.json({ error: "Only this course’s instructor can remove materials." }, { status: 403 });
  const { data: resource, error: findError } = await admin.from("learning_course_resources").select("id,storage_path").eq("id", resourceId).eq("course_id", courseId).eq("instructor_id", user.id).maybeSingle();
  if (findError || !resource) return NextResponse.json({ error: "Material not found." }, { status: 404 });
  const { error: removeError } = await admin.storage.from("learning-course-resources").remove([resource.storage_path]);
  if (removeError) return NextResponse.json({ error: "We couldn’t remove this PDF. Please try again." }, { status: 503 });
  const { error } = await admin.from("learning_course_resources").delete().eq("id", resource.id).eq("course_id", courseId);
  if (error) return NextResponse.json({ error: "The file is removed, but its course record could not be updated. Refresh the page to check it." }, { status: 503 });
  return NextResponse.json({ ok: true });
}
