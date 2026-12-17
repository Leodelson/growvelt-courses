"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import styles from "./usd-coming-soon.module.css";

type Currency = "NGN" | "USD";
const storageKey = "growvelt.learning.currency";
let unsaved: Currency | undefined;

function readCurrency(): Currency {
  if (unsaved) return unsaved;
  try {
    return window.localStorage.getItem(storageKey) === "USD" ? "USD" : "NGN";
  } catch {
    return "NGN";
  }
}

function subscribeCurrency(update: () => void) {
  window.addEventListener(storageKey, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(storageKey, update);
    window.removeEventListener("storage", update);
  };
}

function saveCurrency(value: Currency) {
  try {
    window.localStorage.setItem(storageKey, value);
    unsaved = undefined;
  } catch {
    unsaved = value;
  }
  window.dispatchEvent(new Event(storageKey));
}

export function useLearningCurrency() {
  const currency = useSyncExternalStore(subscribeCurrency, readCurrency, (): Currency | null => null);
  return [currency, saveCurrency] as const;
}

const messages = {
  checkout: "Dollar payments are coming soon. Switch to NGN to pay in naira.",
  pricing: "Set your course price in naira for now. Dollar pricing is coming soon.",
  earnings: "Dollar earnings and withdrawals are coming soon. Switch to NGN to see your naira balance.",
  payout: "Dollar payouts are coming soon. Switch to NGN to manage your naira account.",
};

export function CurrencyToggle({ value, change, disabled, usdDisabled, label = "Currency" }: {
  value: Currency | null; change: (value: "NGN" | "USD") => void; disabled?: boolean; usdDisabled?: boolean; label?: string;
}) {
  const [animate, setAnimate] = useState(false);
  return <div className={styles.row}>
    <div role="group" aria-label={label} className={styles.toggle} data-currency={value ?? "loading"} data-animate={animate}>
      {(["NGN", "USD"] as const).map(code => <button type="button" key={code}
        disabled={value === null || disabled || (code === "USD" && usdDisabled)} aria-pressed={value === code}
        onClick={() => { if (code !== value) { setAnimate(true); change(code); } }}>
        {code === "NGN" ? "₦ NGN" : "$ USD"}
      </button>)}
    </div>
  </div>;
}

export function UsdComingSoon({ area, locale = "en", children }: {
  area: keyof typeof messages; locale?: string; children?: ReactNode;
}) {
  const [currency, setCurrency] = useLearningCurrency();
  const fr = locale === "fr";
  const es = locale === "es";
  return <>
    <CurrencyToggle value={currency} change={setCurrency} label={fr ? "Devise" : es ? "Moneda" : "Currency"} />
    {currency === "USD" && <div className={styles.notice} role="status">
      <strong>{fr ? "Bientôt" : es ? "Próximamente" : "Coming soon"}</strong>
      <p>{fr ? "Pour le moment, fixez le prix du cours en nairas (NGN)." :
        es ? "Por ahora, fija el precio del curso en nairas (NGN)." : messages[area]}</p>
    </div>}
    {children && <div className={styles.content} hidden={currency !== "NGN"}>{children}</div>}
  </>;
}
