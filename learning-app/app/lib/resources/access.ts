import "server-only";
import { createHash } from "node:crypto";

// Private cohort fallback. The database separately enforces storefront and seller access.
const invited = new Set([
  "cbc0a952dd6e6b5d279cd1187a5738d0f463c9951f48d8726bd18fa4838db3e6",
  "7ec8307f2e216ccb59a49a1b07448dbd132ebcb5b17bd2ea04ea1a92879f9e19",
]);

export function resourceMarket() {
  const mode=process.env.RESOURCE_MARKET_MODE;
  const domain=mode==="live"&&process.env.NODE_ENV==="production"&&process.env.PAYSTACK_MODE==="live"?"live":
    mode==="test"?"test":null;
  return {domain,storefront:domain==="live"&&process.env.RESOURCE_PUBLIC_CATALOG==="enabled",
    selling:domain==="test"?Boolean(process.env.RESOURCE_PAYSTACK_TEST_KEY?.startsWith("sk_test_")):
      domain==="live"&&process.env.RESOURCE_NGN_SALES==="enabled"&&process.env.PAYMENTS_CHECKOUT_ENABLED==="true"&&
      process.env.PAYMENTS_LIVE_LEARNER_CHECKOUT_ENABLED==="true"&&
      Boolean(process.env.PAYSTACK_LIVE_SECRET_KEY?.startsWith("sk_live_"))} as const;
}

export function resourceAccess(id: string) {
  if (process.env.NODE_ENV === "production") {
    return process.env.GROWVELT_RESOURCES !== "off" && Boolean(id) &&
      (resourceMarket().storefront||invited.has(createHash("sha256").update(id).digest("hex")));
  }
  return process.env.GROWVELT_RESOURCES === "private-staging" &&
    Boolean(id) && (process.env.RESOURCE_TESTERS || "").split(",").map(s=>s.trim()).includes(id);
}

export function resourceCheckout() {
  return process.env.NODE_ENV !== "production" && process.env.RESOURCE_TEST_PAYMENTS === "enabled" &&
    /^sk_test_[a-zA-Z0-9]+$/.test(process.env.RESOURCE_PAYSTACK_TEST_KEY || "");
}
