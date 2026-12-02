"use client";

import { useEffect } from "react";
import { RouteError } from "@/app/components/ui/route-error";

export default function InstructorSubscriptionsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("instructor.subscription_workspace_render_failed", {
      digest: error.digest ?? null,
      errorName: error.name,
    });
  }, [error]);

  return <RouteError
    title="We couldn’t load subscription setup."
    description="Your last save may have completed. Reload this page and check your plans before submitting it again."
    reset={reset}
    recoveryHref="/dashboard/instructor"
    recoveryLabel="Instructor workspace"
  />;
}
