import { getUsdReferenceRate } from "@/app/lib/payments/usd-reference-rate";

export async function GET() {
  const rate = await getUsdReferenceRate();
  return Response.json(rate, {
    status: rate ? 200 : 503,
    headers: { "Cache-Control": rate ? "public, max-age=60, s-maxage=300" : "no-store" },
  });
}
