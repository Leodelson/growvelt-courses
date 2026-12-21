"use server";

import { createClient } from "../supabase/server";
import { deliverSessionNotice } from "../email/live-session";

export async function changeSession(courseId: number, details: {start:string; minutes:number; code:string} | null) {
  if (!Number.isSafeInteger(courseId) || courseId < 1 || (details !== null &&
      (typeof details?.start !== "string" || !Number.isFinite(Date.parse(details.start)) ||
       ![15,30,45,60].includes(details.minutes) || typeof details.code !== "string" ||
       !/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(details.code)))) throw new Error("Invalid session");
  const client = await createClient();
  const {data:{user}} = await client.auth.getUser();
  if (!user) throw new Error("Sign in required");
  const {data,error} = await client.rpc("learning_live_session", {
    p_course_id: courseId, p_action: details ? "save" : "cancel",
    ...(details && {p_start:details.start,p_minutes:details.minutes,p_code:details.code}),
  });
  if (error) throw new Error("Session update failed");
  // Finish delivery inside the request. An email failure must never undo the schedule.
  try {
    const state = await deliverSessionNotice(courseId, user.id);
    console.info("learning.session_email", {state});
  } catch {
    console.error("learning.session_email_failed");
  }
  return data;
}
