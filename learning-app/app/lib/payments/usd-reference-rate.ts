import type { UsdRate } from "./currency-quote";

const endpoint = "https://api.frankfurter.dev/v2/rates?base=USD&quotes=NGN";
const minute = 60_000;
// Daily observations may span a weekend. A preview expires much sooner.
const maxAge = 4 * 24 * 60 * minute;
const previewLifetime = 15 * minute;

export async function getUsdReferenceRate(request = fetch, clock = Date.now): Promise<UsdRate | null> {
  try {
    const response = await request(endpoint, {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 3600 },
    });
    if (!response.ok) return null;
    const rows: unknown = await response.json();
    if (!Array.isArray(rows) || rows.length !== 1) return null;
    const row = rows[0];
    if (row?.base !== "USD" || row.quote !== "NGN"
      || typeof row.rate !== "number" || !Number.isFinite(row.rate) || row.rate <= 0
      || typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return null;

    const observedAt = row.date + "T00:00:00.000Z";
    const observed = Date.parse(observedAt);
    const now = clock();
    if (!Number.isFinite(observed) || new Date(observed).toISOString() !== observedAt
      || observed > now || now >= observed + maxAge) return null;
    const expiry = Math.min(now + previewLifetime, observed + maxAge);
    return { ngnPerUsd: String(row.rate), observedAt, expiresAt: new Date(expiry).toISOString() };
  } catch {
    return null;
  }
}
