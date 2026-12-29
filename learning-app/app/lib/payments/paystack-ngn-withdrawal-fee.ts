export const PAYSTACK_NGN_WITHDRAWAL_MINIMUM_MINOR = 10_000;

export type PaystackNgnWithdrawalQuote = {
  grossMinor: number;
  transferFeeMinor: number;
  bankAmountMinor: number;
};

/** Paystack transfer fees are based on the amount sent, so some gross totals
 * fall between tiers. Those totals stay unavailable rather than being rounded
 * into a higher fee for the instructor. */
export function quotePaystackNgnWithdrawal(grossMinor: number): PaystackNgnWithdrawalQuote | null {
  if (!Number.isSafeInteger(grossMinor) || grossMinor < PAYSTACK_NGN_WITHDRAWAL_MINIMUM_MINOR) return null;
  const transferFeeMinor = grossMinor <= 501_000 ? 1_000
    : grossMinor >= 502_600 && grossMinor <= 1_002_499 ? 2_500
      : grossMinor >= 1_007_500 && grossMinor <= 5_007_500 ? 7_500
      : grossMinor > 5_010_000 ? 10_000
        : null;
  if (transferFeeMinor === null) return null;
  const bankAmountMinor = grossMinor - transferFeeMinor;
  if (bankAmountMinor < 5_000) return null;
  return { grossMinor, transferFeeMinor, bankAmountMinor };
}

export function nextPaystackNgnWithdrawalGrossMinor(grossMinor: number) {
  if (grossMinor < PAYSTACK_NGN_WITHDRAWAL_MINIMUM_MINOR) return PAYSTACK_NGN_WITHDRAWAL_MINIMUM_MINOR;
  if (grossMinor < 502_600) return 502_600;
  if (grossMinor < 1_007_500) return 1_007_500;
  if (grossMinor <= 5_010_000) return 5_010_001;
  return grossMinor;
}

/** The immutable charge includes duty only on transfers of ₦10,000 or more. */
export function withdrawalDuty(total: number) {
  return total >= 7500 ? 5000 : 0;
}

export function withdrawalCharges(total: number) {
  const duty = withdrawalDuty(total);
  return "Transfer fee ₦" + (total - duty) / 100 + (duty ? " · Stamp duty ₦50" : "");
}
