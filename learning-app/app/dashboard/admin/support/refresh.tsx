"use client";

import { RefreshCw } from "lucide-react";
import { useTransition } from "react";
import { useRouter } from "next/navigation";

export function RefreshInbox() {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <button type="button" disabled={busy} onClick={() => start(() => router.refresh())}>
    <RefreshCw size={16}/> {busy ? "Refreshing…" : "Refresh inbox"}
  </button>;
}
