import "server-only";
import { createHash } from "node:crypto";

// Private cohort only. The database independently checks membership on each action.
const invited = new Set([
  "cbc0a952dd6e6b5d279cd1187a5738d0f463c9951f48d8726bd18fa4838db3e6",
  "7ec8307f2e216ccb59a49a1b07448dbd132ebcb5b17bd2ea04ea1a92879f9e19",
]);

export function resourceAccess(id: string) {
  if (process.env.NODE_ENV === "production") {
    return process.env.GROWVELT_RESOURCES !== "off" && Boolean(id) &&
      invited.has(createHash("sha256").update(id).digest("hex"));
  }
  return process.env.GROWVELT_RESOURCES === "private-staging" &&
    Boolean(id) && (process.env.RESOURCE_TESTERS || "").split(",").map(s=>s.trim()).includes(id);
}

export function resourceCheckout() {
  return process.env.NODE_ENV !== "production" && process.env.RESOURCE_TEST_PAYMENTS === "enabled" &&
    /^sk_test_[a-zA-Z0-9]+$/.test(process.env.RESOURCE_PAYSTACK_TEST_KEY || "");
}
