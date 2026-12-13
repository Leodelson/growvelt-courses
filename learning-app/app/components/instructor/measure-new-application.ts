import { COOKIE_CONSENT_NAME, readCookieConsent } from "@/app/lib/cookie-consent";

const pixel = "1041124084964142";
const receipts = new Set<string>();

// Only the successful POST can supply a fresh database receipt. Never infer a
// conversion from a page view, a redirect, or an existing profile.
export function measureNewApplication(receipt: unknown) {
  if (typeof receipt !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(receipt)) return;
  if (receipts.has(receipt) || !["https://www.growvelt.com", "https://growvelt.com"].includes(window.location.origin)) return;
  const prefix = COOKIE_CONSENT_NAME + "=";
  const cookie = document.cookie.split(/;\s*/).find(item => item.startsWith(prefix));
  if (!readCookieConsent(cookie?.slice(prefix.length))?.advertising) return;

  receipts.add(receipt);
  // Lightweight Pixel transport. No SDK on the form, no URL query, matching
  // fields or application data. Keep the GET alive during the status redirect.
  const url = new URL("https://www.facebook.com/tr/");
  url.search = new URLSearchParams({ id: pixel, ev: "SubmitApplication", eid: receipt }).toString();
  void fetch(url, {
    mode: "no-cors",
    credentials: "include",
    referrerPolicy: "origin",
    cache: "no-store",
    keepalive: true,
  }).catch(() => undefined);
}
