import { createClient } from "@/app/lib/supabase/server";

// The signed-in client can read only its own preference. Never prompt again
// after either choice, or interpret a failed read as missing consent.
export async function shouldOfferInstructorEmails() {
  try {
    const client = await createClient();
    const { data, error } = await client.from("learning_email_preferences")
      .select("marketing_opt_in").maybeSingle();
    return !error && data === null;
  } catch {
    return false;
  }
}
