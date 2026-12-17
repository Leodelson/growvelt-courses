import { cookies } from "next/headers";
import { LearningCurrencyProvider } from "@/app/components/learning/usd-coming-soon";
import type { Metadata } from "next";
import { LearningShell } from "@/app/components/learning-shell";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const savedCurrency = (await cookies()).get("growvelt_learning_currency")?.value;
  const initialCurrency = savedCurrency === "NGN" || savedCurrency === "USD" ? savedCurrency : null;
  return <LearningCurrencyProvider initialCurrency={initialCurrency}><LearningShell>{children}</LearningShell></LearningCurrencyProvider>;
}
