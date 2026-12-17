import styles from "./usd-coming-soon.module.css";

const messages = {
  checkout: "Dollar payments are coming soon. Course prices are currently in Nigerian naira (NGN).",
  pricing: "Set your course price in naira for now. Dollar pricing is coming soon.",
  earnings: "Dollar earnings and withdrawals are coming soon. Your naira balance stays separate.",
  payout: "Dollar payouts are coming soon. Please leave USD bank details out of the naira account form.",
};

export function UsdComingSoon({ area, locale = "en" }: { area: keyof typeof messages; locale?: string }) {
  const fr = locale === "fr";
  const es = locale === "es";
  return <details className={styles.notice}>
    <summary>USD <span>{fr ? "Bientôt" : es ? "Próximamente" : "Coming soon"}</span></summary>
    <p>{fr ? "Pour le moment, fixez le prix du cours en nairas (NGN)." :
      es ? "Por ahora, fija el precio del curso en nairas (NGN)." : messages[area]}</p>
  </details>;
}
