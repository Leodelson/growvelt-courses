"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string;
      remove: (widgetId: string) => void;
    };
  }
}

type TurnstileWidgetProps = {
  action: "sign_in" | "sign_up" | "password_recovery";
  onTokenChange: (token: string | null) => void;
  resetKey: number;
};

const scriptId = "growvelt-turnstile-script";

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Turnstile could not load.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.id = scriptId;
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Turnstile could not load."));
    document.head.appendChild(script);
  });
}

export function TurnstileWidget({ action, onTokenChange, resetKey }: TurnstileWidgetProps) {
  const [notice, setNotice] = useState("");
  const [started, setStarted] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const isLocalDevelopment = process.env.NODE_ENV !== "production";

  useEffect(() => {
    if (!siteKey || isLocalDevelopment || !containerRef.current) return;
    const form = containerRef.current.closest("form");
    if (!started && form) {
      const start = () => setStarted(true);
      const onField = (event: Event) => {
        if (event.target instanceof HTMLInputElement) start();
      };
      // Include password managers, prefilled fields and keyboard submission.
      form.addEventListener("focusin", onField);
      form.addEventListener("input", onField);
      form.addEventListener("submit", start);
      if (form.querySelector("input:focus") || Array.from(form.querySelectorAll("input[type=email], input[type=password]")).some(field => (field as HTMLInputElement).value)) start();
      return () => {
        form.removeEventListener("focusin", onField);
        form.removeEventListener("input", onField);
        form.removeEventListener("submit", start);
      };
    }
    let cancelled = false;
    onTokenChange(null);
    function report(token: string | null, message: string) {
      if (cancelled) return;
      onTokenChange(token);
      setNotice(message);
    }
    const failed = () => report(null, "Security check unavailable. Check your connection and refresh the page.");

    void loadTurnstile().then(() => {
      if (cancelled || !containerRef.current) return;
      if (!window.turnstile) return failed();
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        action,
        theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
        size: window.matchMedia("(max-width: 420px)").matches ? "compact" : "flexible",
        callback: (token: string) => report(token, ""),
        "expired-callback": () => report(null, "Your security check expired. Please complete it again."),
        "error-callback": failed,
      });
    }).catch(failed);

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) window.turnstile.remove(widgetIdRef.current);
      widgetIdRef.current = null;
    };
  }, [action, isLocalDevelopment, onTokenChange, resetKey, siteKey, started]);

  if (!siteKey || isLocalDevelopment) return null;
  return <div className="turnstile-field"><span>Security check</span><div className="turnstile-widget" ref={containerRef} />{!started && <button type="button" onClick={() => setStarted(true)}>Start security check</button>}{notice && <span role="status">{notice}</span>}</div>;
}
