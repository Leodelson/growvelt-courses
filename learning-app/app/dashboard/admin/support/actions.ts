"use server";

import { createClient } from "@/app/lib/supabase/server";

export async function routeCase(id: string, target: string | null) {
  const db = await createClient();
  const { error } = await db.rpc("route_learning_support", { p_case: id, p_target: target });
  return !error;
}
