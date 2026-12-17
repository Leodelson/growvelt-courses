export type CheckoutCurrency = "NGN" | "USD";

export type UsdRate = {
  /** Naira per US dollar, supplied by a trusted server-side rate source. */
  ngnPerUsd: string;
  observedAt: string;
  expiresAt: string;
};

export type CurrencyQuote = {
  currency: CheckoutCurrency;
  amountMinor: number;
  sourceAmountMinor: number;
  sourceCurrency: "NGN";
  rate: UsdRate | null;
};

/**
 * Quote a course price in the requested currency using integer minor units.
 * USD quotes must be saved with the order before starting checkout.
 */
export function quoteCoursePrice(
  ngnMinor: number,
  currency: CheckoutCurrency,
  rate: UsdRate | null,
  now = Date.now(),
): CurrencyQuote | null {
  if (!Number.isSafeInteger(ngnMinor) || ngnMinor <= 0) return null;
  if (currency === "NGN") {
    return ngnMinor >= 5000
      ? { currency, amountMinor: ngnMinor, sourceAmountMinor: ngnMinor, sourceCurrency: "NGN", rate: null }
      : null;
  }
  if (currency !== "USD" || !rate || !Number.isFinite(now)) return null;
  const observedAt = Date.parse(rate.observedAt);
  const expiresAt = Date.parse(rate.expiresAt);
  if (!Number.isFinite(observedAt) || !Number.isFinite(expiresAt)
    || observedAt > now || expiresAt <= now || observedAt >= expiresAt) return null;

  // Decimal rates are represented exactly, avoiding floating-point cent errors.
  const parts = /^(\d{1,12})(?:\.(\d{1,8}))?$/.exec(rate.ngnPerUsd);
  if (!parts) return null;
  const fraction = parts[2] ?? "";
  const scale = BigInt(10 ** fraction.length);
  const denominator = BigInt(parts[1]) * scale + BigInt(fraction || "0");
  if (denominator <= BigInt(0)) return null;
  const numerator = BigInt(ngnMinor) * scale;
  const cents = (BigInt(2) * numerator + denominator) / (BigInt(2) * denominator);
  // Paystack's USD minimum is $2. Reject prices below the minimum.
  if (cents < BigInt(200) || cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return {
    currency,
    amountMinor: Number(cents),
    sourceAmountMinor: ngnMinor,
    sourceCurrency: "NGN",
    rate: { ...rate },
  };
}
