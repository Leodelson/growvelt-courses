import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { isSameOriginRequest } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";

export async function POST(request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const { workspaceId } = await params;
  const workspaceKey = Number(workspaceId);
  if (!Number.isSafeInteger(workspaceKey) || workspaceKey < 1) return NextResponse.json({ code: "invalid_workspace" }, { status: 400 });
  let body: { courseId?: unknown; assignedUserId?: unknown };
  try { body = await readBoundedJsonObject(request, 1024); }
  catch (error) { return NextResponse.json({ code: "invalid_assignment" }, { status: error instanceof JsonBodyError ? error.status : 400, headers: { "Cache-Control": "private, no-store" } }); }
  const courseId = Number(body?.courseId);
  const assignedUserId = typeof body?.assignedUserId === "string" ? body.assignedUserId : "";
  if (!Number.isSafeInteger(courseId) || courseId < 1 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assignedUserId)) return NextResponse.json({ code: "invalid_assignment" }, { status: 400 });
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return NextResponse.json({ code: "not_authenticated" }, { status: 401 });
  const { data, error } = await supabase.rpc("assign_learning_company_course", { p_workspace_id: workspaceKey, p_course_id: courseId, p_assigned_user_id: assignedUserId });
  if (error) {
    const code = error.code === "42501" ? "company_access_denied" : error.code === "22023" ? "course_not_assignable" : "assignment_unavailable";
    return NextResponse.json({ code }, { status: code === "company_access_denied" ? 403 : 400 });
  }
  return NextResponse.json({ assignment: (data ?? [])[0] ?? null }, { status: 201 });
}
