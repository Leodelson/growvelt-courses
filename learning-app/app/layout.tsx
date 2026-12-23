import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/app/components/language-provider";
import { ThemeProvider } from "@/app/components/theme-provider";
import { CookieConsentProvider } from "@/app/components/privacy/cookie-consent-provider";
import { growveltLearningUrl } from "@/app/lib/seo";
import { SupportPageAssistant } from "@/app/components/support-page-assistant";
import { learningChatEnabled } from "@/app/lib/support/chat-config";
import LearningPWA from "@/app/components/pwa/LearningPWA";
import { launchBootstrap } from "@/app/components/pwa/launchBootstrap";
import { launchStyles } from "@/app/components/pwa/launchStyles";

export const metadata: Metadata = {
  metadataBase: growveltLearningUrl,
  title: {
    default: "Growvelt Learning",
    template: "%s | Growvelt",
  },
  applicationName: "Growvelt",
  keywords: ["Growvelt", "online courses", "practical skills", "career development", "data analytics courses", "tech learning"],
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
  },
  icons: {
    icon: [
      { url: "/favicon-96x96.png?v=11", sizes: "96x96", type: "image/png" },
      { url: "/favicon.ico?v=11", type: "image/x-icon" },
      { url: "/favicon-16x16.png?v=11", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png?v=11", sizes: "32x32", type: "image/png" },
      { url: "/favicon-48x48.png?v=11", sizes: "48x48", type: "image/png" },
      { url: "/android-chrome-192x192.png?v=11", sizes: "192x192", type: "image/png" },
      { url: "/android-chrome-512x512.png?v=11", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png?v=11", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/site.webmanifest?v=12",
  appleWebApp: {
    capable: true,
    title: "Growvelt",
    statusBarStyle: "default",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta id="growvelt-theme-color" name="theme-color" content="#f8fafc" />
        <script
          dangerouslySetInnerHTML={{
            __html: launchBootstrap,
          }}
        />
        <style dangerouslySetInnerHTML={{ __html: launchStyles }} />
      </head>
      <body>
        <ThemeProvider>
          <LanguageProvider initialLocale="en">
            <CookieConsentProvider>
              <LearningPWA>
                {children}
                <SupportPageAssistant chatEnabled={learningChatEnabled()} />
              </LearningPWA>
            </CookieConsentProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
