import { NextResponse } from "next/server";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createClient } from "@/app/lib/supabase/server";
import { scheduleAdminSubmissionAlerts } from "@/app/lib/email/admin-submission-runtime";

type ApplicationBody = { reviewedAt?: unknown; country?: unknown; phone?: unknown; headline?: unknown; expertise?: unknown; yearsExperience?: unknown; teachingExperience?: unknown; bio?: unknown; motivation?: unknown; portfolioUrl?: unknown };
const asText = (value: unknown) => typeof value === "string" ? value.trim() : "";
export const maxDuration=60;

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const { data, error } = await createAdminClient()
    .from("instructor_profiles")
    .select("headline,bio,expertise,country,phone,years_experience,teaching_experience,motivation,portfolio_url,approval_status,created_at,reviewed_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    console.error("instructor.application_status_api_failed", { userId: user.id, code: error.code });
    return NextResponse.json({ code: "application_status_unavailable" }, { status: 503 });
  }
  return NextResponse.json({ application: data ?? null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!isLearningBrowserOrigin(request)) return NextResponse.json({ code: "invalid_origin" }, { status: 403 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  let body: ApplicationBody;
  try { body = await readBoundedJsonObject(request, 64 * 1024); }
  catch (error) { return NextResponse.json({ code: "invalid_application" }, { status: error instanceof JsonBodyError ? error.status : 400, headers: { "Cache-Control": "private, no-store" } }); }
  const country = asText(body?.country), phone = asText(body?.phone), headline = asText(body?.headline), teachingExperience = asText(body?.teachingExperience), bio = asText(body?.bio), motivation = asText(body?.motivation), portfolioUrl = asText(body?.portfolioUrl);
  const expertise = Array.isArray(body?.expertise) ? body.expertise.filter((item): item is string => typeof item === "string").map(item => item.trim()).filter(Boolean).slice(0, 12) : [];
  const yearsExperience = typeof body?.yearsExperience === "number" && Number.isInteger(body.yearsExperience) ? body.yearsExperience : null;
  if (!country || !headline || !teachingExperience || !bio || !motivation || yearsExperience === null || yearsExperience < 0 || yearsExperience > 60 || expertise.length === 0) return NextResponse.json({ code: "invalid_application" }, { status: 400 });
  if (portfolioUrl && !/^https?:\/\/\S+$/i.test(portfolioUrl)) return NextResponse.json({ code: "invalid_application" }, { status: 400 });
  const fields = { p_country: country, p_phone: phone || null, p_headline: headline, p_expertise: expertise, p_years_experience: yearsExperience, p_teaching_experience: teachingExperience, p_bio: bio, p_motivation: motivation, p_portfolio_url: portfolioUrl || null };
  const { data, error } = body.reviewedAt === undefined
    ? await supabase.rpc("submit_own_instructor_application", fields)
    : await supabase.rpc("reapply_own_instructor_application", { ...fields, p_reviewed_at: asText(body.reviewedAt) });
  if (error?.code === "PT409") return NextResponse.json({ code: "application_changed" }, { status: 409 });
  if (error) {
    const code = error.code === "42501"
      ? "unauthorized"
      : error.code === "22023"
        ? "invalid_application"
        : error.code === "P0002"
          ? "application_account_preparing"
          : "application_unavailable";
    const status = code === "unauthorized" ? 401 : code === "invalid_application" ? 400 : code === "application_account_preparing" ? 409 : 503;
    console.error("instructor.application_submit_failed", { userId: user.id, code: error.code });
    return NextResponse.json({ code }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
  scheduleAdminSubmissionAlerts();
  return NextResponse.json({ application: (data as unknown[] | null)?.[0] }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
