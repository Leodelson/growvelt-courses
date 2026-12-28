import { NextResponse } from "next/server";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { JsonBodyError, readBoundedJson } from "@/app/lib/security/json-body";

const actions = new Set(["sign_in", "sign_up", "password_recovery"]);

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  function reject(status: number, reason: string, message: string) {
    console.warn("auth.turnstile", { status, reason });
    return NextResponse.json({ ok: false, message }, { status });
  }
  if (!origin || (site && site !== "same-origin") || !isLearningBrowserOrigin(request)) {
    return reject(403, "origin", "Refresh this page and try the security check again.");
  }
  // The production forwarder preserves Origin but changes request.url to the Worker URL.
  const hostname = new URL(origin).hostname;
  const unavailable = "Security verification is temporarily unavailable. Please try again shortly.";
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return reject(503, "configuration", unavailable);

  try {
    const { token, action } = await readBoundedJson(request, 8 * 1024) as { token?: unknown; action?: unknown };
    if (typeof token !== "string" || !token || typeof action !== "string" || !actions.has(action)) {
      return NextResponse.json({ ok: false, message: "Complete the security check and try again." }, { status: 400 });
    }

    const formData = new FormData();
    formData.set("secret", secret);
    formData.set("response", token);
    const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: formData, signal: AbortSignal.timeout(10000) });
    if (!verification.ok) return reject(verification.status === 429 ? 429 : 503, "provider_http", unavailable);
    const result = await verification.json() as { success?: boolean; action?: string; hostname?: string; "error-codes"?: string[] };
    if (result.success !== true && result["error-codes"]?.includes("timeout-or-duplicate")) {
      return reject(400, "expired_or_used", "Your security check expired or was already used. Please complete it again.");
    }
    if (result.success !== true || result.action !== action || result.hostname !== hostname) {
      return reject(400, result.success !== true ? "token" : result.action !== action ? "action" : "hostname", "Security verification could not be confirmed. Please try again.");
    }
  } catch (error) {
    if (error instanceof JsonBodyError) return reject(error.status, "body", "Please complete the security check again.");
    return reject(503, "provider_unavailable", unavailable);
  }

  return NextResponse.json({ ok: true });
}
