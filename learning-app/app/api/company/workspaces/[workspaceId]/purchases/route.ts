import { NextResponse } from "next/server";
import { isSameOriginRequest } from "@/app/lib/security/request-origin";
import { createClient } from "@/app/lib/supabase/server";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";

export async function POST(request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const workspaceId = Number((await params).workspaceId);
  if (!Number.isSafeInteger(workspaceId)) return NextResponse.json({ code: "invalid_workspace" }, { status: 400 });
  let body: { courseId?: unknown; assignedUserIds?: unknown };
  try { body = await readBoundedJsonObject(request, 32768); }
  catch (error) { return NextResponse.json({ code: "purchase_invalid" }, { status: error instanceof JsonBodyError ? error.status : 400, headers: { "Cache-Control": "private, no-store" } }); }
  const courseId = Number(body?.courseId);
  const assignedUserIds = Array.isArray(body?.assignedUserIds) ? body.assignedUserIds.filter((value): value is string => typeof value === "string") : [];
  if (!Number.isSafeInteger(courseId) || assignedUserIds.length === 0 || new Set(assignedUserIds).size !== assignedUserIds.length) return NextResponse.json({ code: "purchase_invalid" }, { status: 400 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "not_authenticated" }, { status: 401 });
  const { data, error } = await supabase.rpc("prepare_learning_company_paid_course_purchase", { p_workspace_id: workspaceId, p_course_id: courseId, p_assigned_user_ids: assignedUserIds });
  if (error) {
    const code = error.code === "42501" ? "company_access_denied" : error.code === "23505" ? "purchase_exists" : error.code === "22023" ? "purchase_invalid" : "purchase_unavailable";
    const reason = error.code === "22023"
      ? error.message === "Invalid company purchase" ? "invalid_purchase"
        : error.message === "Choose at least one employee" ? "employee_required"
          : error.message === "Each employee can be selected once" ? "duplicate_employee_selection"
            : error.message === "Selected employees exceed the company seat limit" ? "seat_limit_exceeded"
              : error.message === "Choose an eligible published paid course" ? "course_not_eligible"
                : "validation_failed"
      : undefined;
    return NextResponse.json({ code, ...(reason ? { reason } : {}) }, { status: code === "company_access_denied" ? 403 : 400 });
  }
  return NextResponse.json({ purchase: (data ?? [])[0] ?? null, checkout: "unavailable_pending_live_approval" }, { status: 201 });
}
