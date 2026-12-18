"use client";

import { useSyncExternalStore } from "react";
import { useLanguage } from "@/app/components/language-provider";
import { CurrencyToggle, useLearningCurrency } from "./usd-coming-soon";
import type { UsdRate } from "@/app/lib/payments/currency-quote";
import styles from "./usd-coming-soon.module.css";

// One display-only quote for all visible shelves. Never submit this rate to checkout.
let rate: number | null = null;
let loading = false;
let timer: number | undefined;
const subscribers = new Set<() => void>();

async function refresh() {
  if (loading) return;
  loading = true;
  let delay = 60000;
  try {
    const response = await fetch("/api/learning/usd-rate", { signal: AbortSignal.timeout(8000) });
    const data: UsdRate | null = response.ok ? await response.json() : null;
    const remaining = Date.parse(data?.expiresAt ?? "") - Date.now();
    const value = Number(data?.ngnPerUsd);
    if (remaining > 0 && Number.isFinite(value) && value > 0) {
      rate = value;
      delay = remaining;
    }
  } catch { /* Leave the original price visible. */ }
  loading = false;
  subscribers.forEach(update => update());
  if (subscribers.size) timer = window.setTimeout(() => {
    rate = null;
    subscribers.forEach(update => update());
    void refresh();
  }, delay);
  else rate = null;
}

function subscribe(update: () => void) {
  subscribers.add(update);
  if (subscribers.size === 1) void refresh();
  return () => {
    subscribers.delete(update);
    if (!subscribers.size) {
      window.clearTimeout(timer);
      rate = null;
    }
  };
}

const idle = () => () => {};
const snapshot = () => rate;
const empty = () => null;

export function CoursePrice({ amount, code, original }: {
  amount: number | null; code?: string | null; original: string;
}) {
  const [currency] = useLearningCurrency();
  const usd = currency === "USD" && (!code || code === "NGN") && !!amount && amount > 0;
  const divisor = useSyncExternalStore(usd ? subscribe : idle, snapshot, empty);
  if (!usd || !divisor || !amount) return <>{original}</>;
  return <>≈ {new Intl.NumberFormat("en-US", {style:"currency", currency:"USD"}).format(amount / divisor)}
    <small className={styles.original}>{original}</small></>;
}

export function CourseCurrency({ className = "" }: { className?: string }) {
  const [currency, change] = useLearningCurrency();
  const { locale } = useLanguage();
  const [label, hint, pending] = {
    en: ["Currency", "Switch to USD for estimated prices.", "USD payments coming soon. Dollar prices are estimates when available. Pay in Naira."],
    fr: ["Devise", "Choisissez USD pour une estimation en dollars.", "Paiement en USD bientôt disponible. Les estimations en dollars sont indicatives. Paiement en nairas."],
    es: ["Moneda", "Elige USD para ver precios estimados.", "Próximamente podrás pagar en USD. Los precios en dólares son estimados. El pago se realiza en nairas."],
  }[locale];
  return <div className={`${styles.courseCurrency} ${className}`}>
    <span role="status">{currency === "USD" ? pending : hint}</span>
    <CurrencyToggle value={currency} change={change} label={label}/>
  </div>;
}
