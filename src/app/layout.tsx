import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { LogoMark } from "@/components/logo-mark";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin", "latin-ext"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

// Absolute URLs for OG images. Vercel provides the production hostname.
const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "MailGuard: SPF & DMARC checker", template: "%s | MailGuard" },
  description:
    "Check whether a domain is protected against email spoofing. MailGuard reads its SPF, DMARC and MX records and explains what to fix.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <header className="border-b border-line">
          <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
            <Link href="/" className="flex items-center gap-2 font-mono text-sm font-semibold tracking-tight">
              <LogoMark height={18} />
              mailguard
            </Link>
            <a
              href="https://github.com/samicankaya/mailguard"
              className="text-sm text-muted hover:text-foreground"
            >
              Source
            </a>
          </div>
        </header>
        <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">{children}</div>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-3xl flex-col gap-2 px-5 py-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
            <p>
              Reads public DNS records only. DKIM isn&apos;t checked because its selector name isn&apos;t
              discoverable from DNS.
            </p>
            <p className="shrink-0">
              Powered by{" "}
              <a
                href="https://github.com/samicankaya"
                className="font-medium text-foreground underline-offset-2 hover:underline"
              >
                Sami
              </a>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
