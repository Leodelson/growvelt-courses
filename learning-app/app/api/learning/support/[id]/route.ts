import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJsonObject } from "@/app/lib/security/json-body";
import { scheduleAdminSubmissionAlerts } from "@/app/lib/email/admin-submission-runtime";
import { learningChatEnabled } from "@/app/lib/support/chat-config";

const validId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
type Context = { params: Promise<{ id: string }> };
export const maxDuration=60;

export async function GET(request: Request, { params }: Context) {
  const headers = { "Cache-Control": "private, no-store" };
  const { id } = await params;
  if (!validId(id)) return new NextResponse(null, { status: 404, headers });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(null, { status: 401, headers });
  const chat = new URL(request.url).searchParams.get("view") === "chat";
  if (chat && !learningChatEnabled()) return new NextResponse(null, { status: 404, headers });
  const query = supabase.from("learning_support_conversations").select("id,user_id,topic,subject,status,created_at,updated_at").eq("id", id);
  if (chat) query.eq("user_id", user.id);
  const { data: caseRecord, error } = await query.maybeSingle();
  if (error || !caseRecord) return new NextResponse(null, { status: 404, headers });
  const messages = await supabase.from("learning_support_messages").select("id,sender_role,body,created_at,sender_user_id").eq("conversation_id", id).order("created_at", { ascending: !chat }).limit(200);
  if (messages.error) return NextResponse.json({ error: "Messages could not be loaded." }, { status: 503, headers });
  const names = new Map<string, string>();
  if (chat && messages.data.length) {
    const ids = [...new Set(messages.data.map(row => row.sender_user_id))];
    // Only use names visible to the signed-in learner. Private profiles keep role initials.
    const { data } = await supabase.from("profiles").select("id,full_name").in("id", ids);
    for (const profile of data ?? []) {
      const name = profile.full_name?.trim();
      if (name && !name.includes("@")) {
        names.set(profile.id, name.split(/\s+/).slice(0, 2).map((word: string) => Array.from(word)[0]).join("").toUpperCase());
      }
    }
  }
  const rows = messages.data.map(({ sender_user_id, ...message }) =>
    chat ? { ...message, initials: names.get(sender_user_id) } : message);
  return NextResponse.json({ case: caseRecord, messages: chat ? rows.reverse() : rows }, { headers });
}

export async function POST(request: Request, { params }: Context) {
  if (!isLearningBrowserOrigin(request)) return new NextResponse(null, { status: 403 });
  const { id } = await params;
  if (!validId(id)) return new NextResponse(null, { status: 404 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  let input: Record<string, unknown>;
  try { input = await readBoundedJsonObject(request, 32 * 1024); }
  catch (error) { return NextResponse.json({ error: "Write a message of up to 5,000 characters." }, { status: error instanceof JsonBodyError ? error.status : 400, headers: { "Cache-Control": "private, no-store" } }); }
  const message = typeof input?.message === "string" ? input.message.trim() : "";
  if (!message || message.length > 5000) return NextResponse.json({ error: "Write a message of up to 5,000 characters." }, { status: 400 });
  const { error } = await supabase.rpc("post_learning_support_message", { p_conversation_id: id, p_message: message });
  if (error) return NextResponse.json({ error: error.code === "42501" ? "You cannot reply to this request." : error.code === "22023" ? "Please wait before sending another message." : "Your reply could not be sent." }, { status: error.code === "42501" ? 403 : error.code === "22023" ? 429 : 503 });
  scheduleAdminSubmissionAlerts();
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request, { params }: Context) {
  if (!isLearningBrowserOrigin(request)) return new NextResponse(null, { status: 403 });
  const { id } = await params;
  if (!validId(id)) return new NextResponse(null, { status: 404 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { error } = await supabase.rpc("resolve_learning_support_case", { p_conversation_id: id });
  if (error) return NextResponse.json({ error: error.code === "42501" ? "Admin access required." : "This request could not be resolved." }, { status: error.code === "42501" ? 403 : 503 });
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
