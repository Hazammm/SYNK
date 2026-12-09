import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cursorRefGuardScript, localeScript, themeScript } from "@/lib/theme";
import ServiceWorker from "@/components/ServiceWorker";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

const title = "Synk — chat, tickets, docs and time in one workspace";
const description = "One workspace for your team's chat, tickets, docs and time tracking, with Synk AI that answers from all of it and asks before it edits a ticket. Free during beta.";

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title,
  description,
  applicationName: "Synk",
  appleWebApp: { capable: true, title: "Synk", statusBarStyle: "black-translucent" },
  openGraph: { type: "website", siteName: "Synk", title, description, url: "/" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f9f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1110" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: localeScript }} />
        {process.env.NODE_ENV === "development" ? <script dangerouslySetInnerHTML={{ __html: cursorRefGuardScript }} /> : null}
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
