export async function verifyTurnstileToken(token: string | null, action: "sign_in" | "sign_up" | "password_recovery") {
  if (process.env.NODE_ENV !== "production") return { ok: true } as const;
  if (!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) return { ok: false, message: "Security verification is temporarily unavailable. Please try again shortly." } as const;
  if (!token) return { ok: false, message: "Complete the security check before continuing." } as const;
  try {
    const response = await fetch("/api/auth/verify-turnstile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, action }) });
    if (response.status === 429) return { ok: false, message: "Too many attempts. Please wait a moment and try again." } as const;
    const result = await response.json().catch(() => null) as { ok?: boolean; message?: string } | null;
    return response.ok && result?.ok === true ? { ok: true } as const : { ok: false, message: result?.message ?? "Security verification could not be confirmed. Please try again." } as const;
  } catch {
    return { ok: false, message: "We couldn't connect. Check your connection and try again." } as const;
  }
}
